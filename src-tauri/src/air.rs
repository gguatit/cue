use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use serde::Serialize;

const PORT_START: u16 = 3939;
const PORT_TRIES: u16 = 10;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CueAirInfo {
    pub enabled: bool,
    pub url: String,
    pub qr_svg: String,
    pub lan: bool,
    pub error: String,
}

pub struct AirServer {
    info: CueAirInfo,
    latest: Arc<Mutex<Option<String>>>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl AirServer {
    pub fn start() -> Result<Self, String> {
        let token = format!("{:032x}", rand::random::<u128>());
        let (server, port) = bind_server()?;
        let (ip, lan) = lan_ip();
        let url = format!("http://{ip}:{port}/?token={token}");
        let qr_svg = make_qr(&url)?;
        let latest = Arc::new(Mutex::new(None));
        let stop = Arc::new(AtomicBool::new(false));
        let thread = {
            let latest = Arc::clone(&latest);
            let stop = Arc::clone(&stop);
            let token = token.clone();
            std::thread::spawn(move || serve(server, token, latest, stop))
        };
        Ok(Self {
            info: CueAirInfo {
                enabled: true,
                url,
                qr_svg,
                lan,
                error: String::new(),
            },
            latest,
            stop,
            thread: Some(thread),
        })
    }

    pub fn info(&self) -> CueAirInfo {
        self.info.clone()
    }

    pub fn publish(&self, answer: &str) {
        if let Ok(mut latest) = self.latest.lock() {
            *latest = Some(answer.to_string());
        }
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Drop for AirServer {
    fn drop(&mut self) {
        self.stop();
    }
}

fn bind_server() -> Result<(tiny_http::Server, u16), String> {
    // Let tiny_http do the bind: a separate probe listener races with another
    // instance and reports "air" even when the next port is free.
    for port in PORT_START..PORT_START + PORT_TRIES {
        if let Ok(server) = tiny_http::Server::http(("0.0.0.0", port)) {
            return Ok((server, port));
        }
    }
    Err("air".into())
}

fn lan_ip() -> (IpAddr, bool) {
    if let Some(ip) = pick_lan(&adapter_addresses()) {
        return (IpAddr::V4(ip), true);
    }
    // Fallback for older systems where adapter enumeration fails.
    if let Some(ip) = route_ipv4() {
        return (IpAddr::V4(ip), true);
    }
    (IpAddr::V4(Ipv4Addr::LOCALHOST), false)
}

fn route_ipv4() -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    match socket.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() => Some(ip),
        _ => None,
    }
}

const IF_TYPE_ETHERNET: u32 = 6;
const IF_TYPE_WIFI: u32 = 71;
const IF_TYPE_LOOPBACK: u32 = 24;
const IF_TYPE_TUNNEL: u32 = 131;

#[derive(Clone, Copy)]
struct AdapterAddress {
    if_type: u32,
    up: bool,
    ip: Ipv4Addr,
    virtual_adapter: bool,
}

fn usable_v4(ip: Ipv4Addr) -> bool {
    ip.is_private() && !ip.is_loopback() && !ip.is_unspecified() && !ip.is_link_local()
}

/// Hyper-V, VMware, WSL and VPN adapters are reported as Ethernet too, but the
/// phone cannot reach them.
fn is_virtual_adapter(description: &str, friendly: &str) -> bool {
    let mut text = String::with_capacity(description.len() + friendly.len() + 1);
    text.push_str(description);
    text.push(' ');
    text.push_str(friendly);
    let text = text.to_ascii_lowercase();
    [
        "hyper-v",
        "vethernet",
        "virtual",
        "vmware",
        "virtualbox",
        "wsl",
        "tap-",
        "wireguard",
        "tailscale",
        "zerotier",
        "vpn",
        "wintun",
    ]
    .iter()
    .any(|marker| text.contains(marker))
}

/// The default-route address can be a VPN or Hyper-V adapter, which the phone
/// cannot reach. Prefer an up Wi-Fi/Ethernet address instead.
fn pick_lan(addrs: &[AdapterAddress]) -> Option<Ipv4Addr> {
    addrs
        .iter()
        .filter(|a| {
            a.up
                && !a.virtual_adapter
                && usable_v4(a.ip)
                && a.if_type != IF_TYPE_LOOPBACK
                && a.if_type != IF_TYPE_TUNNEL
        })
        .min_by_key(|a| {
            let rank = if a.if_type == IF_TYPE_WIFI {
                0
            } else if a.if_type == IF_TYPE_ETHERNET {
                1
            } else {
                2
            };
            (rank, a.ip.octets())
        })
        .map(|a| a.ip)
}

fn adapter_addresses() -> Vec<AdapterAddress> {
    use ::windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER,
        GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH,
    };
    use ::windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use ::windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR_IN};

    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    unsafe {
        let mut size = 0u32;
        let _ = GetAdaptersAddresses(AF_INET.0 as u32, flags, None, None, &mut size);
        if size == 0 {
            return Vec::new();
        }
        let words = (size as usize).div_ceil(std::mem::size_of::<usize>());
        let mut buf = vec![0usize; words];
        let head = buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH;
        if GetAdaptersAddresses(AF_INET.0 as u32, flags, None, Some(head), &mut size) != 0 {
            return Vec::new();
        }
        let mut out = Vec::new();
        let mut adapter = head;
        while !adapter.is_null() {
            let a = &*adapter;
            let up = a.OperStatus == IfOperStatusUp;
            let if_type = a.IfType;
            let description = if a.Description.is_null() {
                String::new()
            } else {
                a.Description.to_string().unwrap_or_default()
            };
            let friendly = if a.FriendlyName.is_null() {
                String::new()
            } else {
                a.FriendlyName.to_string().unwrap_or_default()
            };
            let virtual_adapter = is_virtual_adapter(&description, &friendly);
            let mut unicast = a.FirstUnicastAddress;
            while !unicast.is_null() {
                let u = &*unicast;
                let sockaddr = u.Address.lpSockaddr;
                if !sockaddr.is_null()
                    && u.Address.iSockaddrLength
                        >= std::mem::size_of::<SOCKADDR_IN>() as i32
                {
                    let sin = &*(sockaddr as *const SOCKADDR_IN);
                    if sin.sin_family == AF_INET {
                        out.push(AdapterAddress {
                            if_type,
                            up,
                            ip: Ipv4Addr::from(u32::from_be(sin.sin_addr.S_un.S_addr)),
                            virtual_adapter,
                        });
                    }
                }
                unicast = u.Next;
            }
            adapter = a.Next;
        }
        out
    }
}

fn make_qr(url: &str) -> Result<String, String> {
    let code = qrcode::QrCode::new(url.as_bytes()).map_err(|_| "air".to_string())?;
    Ok(code
        .render::<qrcode::render::svg::Color>()
        .min_dimensions(220, 220)
        .build())
}

fn serve(
    server: tiny_http::Server,
    token: String,
    latest: Arc<Mutex<Option<String>>>,
    stop: Arc<AtomicBool>,
) {
    while !stop.load(Ordering::SeqCst) {
        let request = match server.recv_timeout(Duration::from_millis(250)) {
            Ok(Some(request)) => request,
            Ok(None) => continue,
            Err(_) => break,
        };
        let token = token.clone();
        let latest = Arc::clone(&latest);
        // Handle off the accept loop so a slow client cannot block stop().
        std::thread::spawn(move || handle(request, &token, &latest));
    }
}

fn handle(request: tiny_http::Request, token: &str, latest: &Arc<Mutex<Option<String>>>) {
    let url = request.url().to_string();
    let path = url.split('?').next().unwrap_or("/");
    if path == "/" {
        let response = tiny_http::Response::from_string(include_str!("air_page.html"))
            .with_header(header("Content-Type", "text/html; charset=utf-8"));
        let _ = request.respond(response);
        return;
    }
    if path == "/api/latest" {
        if query_param(&url, "token").as_deref() != Some(token) {
            let _ = request.respond(tiny_http::Response::from_string("forbidden").with_status_code(403));
            return;
        }
        let answer = latest.lock().ok().and_then(|value| value.clone());
        let body = serde_json::json!({ "answer": answer }).to_string();
        let response = tiny_http::Response::from_string(body)
            .with_header(header("Content-Type", "application/json; charset=utf-8"))
            .with_header(header("Cache-Control", "no-store"));
        let _ = request.respond(response);
        return;
    }
    let _ = request.respond(tiny_http::Response::from_string("not found").with_status_code(404));
}

fn header(name: &str, value: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(name.as_bytes(), value.as_bytes()).expect("valid header")
}

fn query_param(url: &str, key: &str) -> Option<String> {
    let query = url.split_once('?')?.1;
    query.split('&').find_map(|pair| {
        let (name, value) = pair.split_once('=')?;
        (name == key).then(|| value.to_string())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    #[test]
    fn air_page_includes_all_ui_languages() {
        let page = include_str!("air_page.html");
        for language in ["ko:", "en:", "ja:", "'zh-CN':", "ru:"] {
            assert!(page.contains(language), "{language}");
        }
    }

    #[test]
    fn parses_only_the_requested_query_key() {
        assert_eq!(query_param("/?token=abc&x=1", "token"), Some("abc".into()));
        assert_eq!(query_param("/?x=1&token=abc", "token"), Some("abc".into()));
        assert_eq!(query_param("/?x=1", "token"), None);
    }

    #[test]
    fn token_is_not_empty() {
        let token = format!("{:032x}", rand::random::<u128>());
        assert_eq!(token.len(), 32);
        assert!(token.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn picks_wifi_or_ethernet_and_skips_vpn_loopback_and_down() {
        let a = |if_type, up, ip: [u8; 4], virtual_adapter| AdapterAddress {
            if_type,
            up,
            ip: Ipv4Addr::from(ip),
            virtual_adapter,
        };
        let candidates = [
            a(IF_TYPE_TUNNEL, true, [10, 0, 0, 2], false),
            a(IF_TYPE_ETHERNET, true, [172, 16, 0, 1], true),
            a(IF_TYPE_ETHERNET, true, [10, 8, 0, 5], false),
            a(IF_TYPE_WIFI, true, [192, 168, 0, 20], false),
            a(IF_TYPE_LOOPBACK, true, [127, 0, 0, 1], false),
            a(IF_TYPE_ETHERNET, false, [192, 168, 0, 99], false),
            a(IF_TYPE_ETHERNET, true, [169, 254, 1, 2], false),
            a(IF_TYPE_ETHERNET, true, [8, 8, 8, 8], false),
        ];
        assert_eq!(pick_lan(&candidates), Some(Ipv4Addr::new(192, 168, 0, 20)));
        assert_eq!(
            pick_lan(&candidates[1..3]),
            Some(Ipv4Addr::new(10, 8, 0, 5))
        );
        assert_eq!(pick_lan(&candidates[..1]), None);
        assert_eq!(pick_lan(&[]), None);
    }

    #[test]
    fn recognises_virtual_and_vpn_adapters() {
        assert!(is_virtual_adapter(
            "Hyper-V Virtual Ethernet Adapter",
            "vEthernet (Default Switch)"
        ));
        assert!(is_virtual_adapter("TAP-Windows Adapter V9", "Ethernet 3"));
        assert!(is_virtual_adapter("WireGuard Tunnel", "wg0"));
        assert!(!is_virtual_adapter(
            "Intel(R) Wi-Fi 6 AX201 160MHz",
            "Wi-Fi"
        ));
        assert!(!is_virtual_adapter(
            "Realtek PCIe GbE Family Controller",
            "Ethernet"
        ));
    }

    fn get(port: u16, path: &str) -> String {
        let mut stream = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .write_all(format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n").as_bytes())
            .unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        response
    }

    #[test]
    fn a_new_server_rotates_the_token() {
        let first = AirServer::start().unwrap();
        let first_token = query_param(&first.info().url, "token").unwrap();
        drop(first);
        let second = AirServer::start().unwrap();
        let second_info = second.info();
        let second_token = query_param(&second_info.url, "token").unwrap();
        assert_ne!(first_token, second_token);
        let port = second_info
            .url
            .split(':')
            .nth(2)
            .unwrap()
            .split('/')
            .next()
            .unwrap()
            .parse::<u16>()
            .unwrap();
        assert!(get(port, &format!("/api/latest?token={first_token}")).starts_with("HTTP/1.1 403"));
        assert!(get(port, &format!("/api/latest?token={second_token}")).starts_with("HTTP/1.1 200"));
    }

    #[test]
    fn serves_only_the_latest_answer_with_the_token() {
        let server = AirServer::start().unwrap();
        let info = server.info();
        let port = info.url.split(':').nth(2).unwrap().split('/').next().unwrap().parse::<u16>().unwrap();
        let token = query_param(&info.url, "token").unwrap();
        server.publish("B");
        let ok = get(port, &format!("/api/latest?token={token}"));
        assert!(ok.starts_with("HTTP/1.1 200"));
        assert!(ok.contains("{\"answer\":\"B\"}"));
        let denied = get(port, "/api/latest?token=wrong");
        assert!(denied.starts_with("HTTP/1.1 403"));
    }

    #[test]
    fn stop_does_not_wait_for_a_stalled_client() {
        let mut server = AirServer::start().unwrap();
        let info = server.info();
        let port = info
            .url
            .split(':')
            .nth(2)
            .unwrap()
            .split('/')
            .next()
            .unwrap()
            .parse::<u16>()
            .unwrap();
        let token = query_param(&info.url, "token").unwrap();
        server.publish(&"x".repeat(16 * 1024 * 1024));
        let mut stream = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .write_all(
                format!(
                    "GET /api/latest?token={token} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n"
                )
                .as_bytes(),
            )
            .unwrap();
        // Let the handler start writing the large response before stopping.
        std::thread::sleep(Duration::from_millis(100));
        let close = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(1500));
            drop(stream);
        });
        let started = std::time::Instant::now();
        server.stop();
        let elapsed = started.elapsed();
        close.join().unwrap();
        assert!(
            elapsed < Duration::from_millis(800),
            "stop blocked for {elapsed:?}"
        );
    }
}
