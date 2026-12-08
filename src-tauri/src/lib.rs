pub mod api;
pub mod commands;
pub mod github;
pub mod logging;
pub mod reminder;
pub mod storage;
pub mod thrift;
pub mod webview;
pub mod xinput;
pub mod zpk;

use commands::AppState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Initialize platform-verified writable directories BEFORE loading settings/session.
            // Crucial on Android where `dirs::config_dir()` is None and cwd is read-only `/`.
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("BetterBCZ"));
            let cache_dir = app
                .path()
                .app_cache_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("BetterBCZ_cache"));
            storage::init_app_paths(data_dir, cache_dir);

            let app_state = AppState::initialize()
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            app.manage(app_state);
            xinput::spawn_xinput_listener(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // PART 3.2: Windows closes completely when main window closes (no tray, no background process).
            #[cfg(target_os = "windows")]
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                if window.label() == "main" {
                    window.app_handle().exit(0);
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = (window, event);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::auth_get_session,
            commands::auth_send_sms,
            commands::auth_login_phone,
            commands::auth_check_token,
            commands::auth_get_profile,
            commands::auth_logout,
            commands::books_get_catalog,
            commands::books_get_description,
            commands::books_get_selected_plans,
            commands::books_get_plans_bundle,
            commands::books_select_book,
            commands::books_set_active_plans,
            commands::books_get_word_list_status,
            commands::books_cut_words,
            commands::books_cancel_cut_words,
            commands::books_relearn_words,
            commands::study_get_home_v2,
            commands::study_get_roadmap_v2,
            commands::study_get_learned_words,
            commands::study_update_done_data,
            commands::study_get_win_streak,
            commands::study_submit_win_streak,
            commands::study_get_calendar_daily,
            commands::study_get_daka_info,
            commands::study_submit_daka,
            commands::study_get_config,
            commands::game_get_home,
            commands::game_get_home_v2,
            commands::game_select_book,
            commands::game_get_roadmap,
            commands::game_get_study_record,
            commands::game_start_round,
            commands::game_finish_round,
            commands::game_submit_study_record,
            commands::ai_quiz_get_accuracy,
            commands::ai_quiz_start,
            commands::ai_quiz_submit,
            commands::resource_get_topic_v3,
            commands::resource_get_topic_v2,
            commands::resource_get_zpk_infos,
            commands::resource_fetch_zpk,
            commands::resource_get_word_meta_v2,
            commands::resource_get_word_meta_v3,
            commands::resource_get_media_batch,
            commands::resource_get_word_root,
            commands::resource_get_exam_freq_config,
            commands::resource_get_real_exam_stat,
            commands::resource_get_mean_exam_page,
            commands::resource_get_hardreview_words,
            commands::resource_get_word_radio,
            commands::strategy_get_entitlements,
            commands::strategy_query_free_quota,
            commands::strategy_consume_free_quota,
            commands::webview_open_together_study,
            commands::webview_open_official_url,
            commands::settings_get,
            commands::settings_save,
            commands::reminder_get_status,
            commands::reminder_update,
            commands::logs_get_entries,
            commands::logs_export_text,
            commands::github_get_auth_status,
            commands::github_start_device_flow,
            commands::github_poll_device_flow,
            commands::github_revoke_auth,
            commands::github_fetch_releases,
            commands::github_download_asset,
            commands::gamepad_get_xinput_status,
            commands::system_open_path_or_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BetterBCZ application");
}
