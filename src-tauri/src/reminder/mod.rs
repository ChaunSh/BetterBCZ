//! Platform-scoped Daily Study Reminder adapter (PART 11).
//! - Windows: Explicitly NOT supported (zero notifications, zero background tasks, zero tray).
//! - Android: Delegates to native `AlarmManager` + `NotificationChannel` Kotlin adapter.

use crate::storage::ReminderSettings;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderPlatformStatus {
    pub supported: bool,
    pub platform: String,
    pub settings: ReminderSettings,
    pub note: String,
}

pub fn get_reminder_status(settings: &ReminderSettings) -> ReminderPlatformStatus {
    #[cfg(target_os = "android")]
    {
        ReminderPlatformStatus {
            supported: true,
            platform: "android".to_string(),
            settings: settings.clone(),
            note: "由 Android AlarmManager 本地调度，完成当日目标后自动取消当日提醒。".to_string(),
        }
    }
    #[cfg(not(target_os = "android"))]
    {
        let mut disabled = settings.clone();
        disabled.enabled = false;
        ReminderPlatformStatus {
            supported: false,
            platform: std::env::consts::OS.to_string(),
            settings: disabled,
            note: "Windows 版本按产品规范不提供系统通知、每日提醒与后台常驻任务。".to_string(),
        }
    }
}

pub fn apply_reminder_schedule(settings: &ReminderSettings) -> Result<ReminderPlatformStatus, String> {
    if settings.hour > 23 || settings.minute > 59 {
        return Err("提醒时间无效（需为 00:00 - 23:59）".to_string());
    }
    #[cfg(target_os = "android")]
    {
        // Persisted in settings.json and picked up by BetterBczReminderBridge on Android.
        Ok(get_reminder_status(settings))
    }
    #[cfg(not(target_os = "android"))]
    {
        if settings.enabled {
            return Err("Windows 端不支持每日学习提醒".to_string());
        }
        Ok(get_reminder_status(settings))
    }
}

pub fn cancel_today_reminder_if_completed() -> bool {
    #[cfg(target_os = "android")]
    {
        true
    }
    #[cfg(not(target_os = "android"))]
    {
        false
    }
}
