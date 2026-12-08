//! Official RPC path-to-host routing table extracted from `com.baicizhan.client.business.thrift.h`.

pub fn hosts_for_rpc_path(rpc_path: &str) -> &'static [&'static str] {
    match rpc_path {
        "/rpc/unified_user_service" => &[
            "https://passport.baicizhan.com",
            "https://passport.bczeducation.cn",
        ],
        "/rpc/user_study" => &[
            "https://learn.baicizhan.com",
            "https://learn.bczeducation.cn",
        ],
        "/rpc/resource_api" => &[
            "https://resource.baicizhan.com",
            "https://resource.bczeducation.cn",
        ],
        "/rpc/game" => &["https://game.baicizhan.com"],
        "/rpc/user_book" => &[
            "https://booklist.baicizhan.com",
            "https://booklist.bczeducation.cn",
        ],
        "/rpc/strategy" => &["https://strategy.baicizhan.com"],
        "/rpc/bcz_system" => &[
            "https://system.baicizhan.com",
            "https://system.bczeducation.cn",
        ],
        "/rpc/pk" => &["https://pk.baicizhan.com", "https://pk.bczeducation.cn"],
        "/rpc/activity" => &[
            "https://activity.baicizhan.com",
            "https://activity.bczeducation.cn",
        ],
        "/rpc/assistant" => &[
            "https://assistant.baicizhan.com",
            "https://assistant.bczeducation.cn",
        ],
        "/rpc/notify" => &[
            "https://notify.baicizhan.com",
            "https://notify.bczeducation.cn",
        ],
        "/rpc/bcz_report" => &[
            "https://events.baicizhan.com",
            "https://events.bczeducation.cn",
        ],
        "/rpc/stats" => &["https://conan.baicizhan.com"],
        _ => &["https://www.baicizhan.com", "https://www.bczeducation.cn"],
    }
}

pub fn build_rpc_url(rpc_path: &str, method: &str, attempt: usize, now_ms: i64) -> String {
    let hosts = hosts_for_rpc_path(rpc_path);
    let host = if hosts.len() > 1 && attempt % 2 == 1 {
        hosts[1]
    } else {
        hosts[0]
    };
    format!("{host}{rpc_path}/{method}/{now_ms}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alternates_primary_and_fallback_hosts() {
        let u0 = build_rpc_url("/rpc/user_study", "get_study_home_v2", 0, 1700000000000);
        let u1 = build_rpc_url("/rpc/user_study", "get_study_home_v2", 1, 1700000000000);
        assert_eq!(
            u0,
            "https://learn.baicizhan.com/rpc/user_study/get_study_home_v2/1700000000000"
        );
        assert_eq!(
            u1,
            "https://learn.bczeducation.cn/rpc/user_study/get_study_home_v2/1700000000000"
        );
    }
}
