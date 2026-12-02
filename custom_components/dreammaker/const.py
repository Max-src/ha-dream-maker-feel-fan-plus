"""Constants for the Dream Maker integration."""

from __future__ import annotations

DOMAIN = "dreammaker"

PLATFORMS = ["fan", "switch", "select", "number", "button", "sensor", "binary_sensor"]

# Config entry keys.
CONF_REGION = "region"
CONF_ACCOUNT = "account"
CONF_PASSWORD = "password"  # the sign-in form's field; never stored
CONF_PASSWORD_MD5 = "password_md5"  # what is stored: the hash the cloud expects
CONF_INSTALLER = "installer"

CONF_SCAN_INTERVAL = "scan_interval"  # option: seconds between cloud polls
DEFAULT_SCAN_INTERVAL = 15
SCAN_INTERVAL_RANGE = (10, 300)
# The device list (names, online status, new fans) changes rarely: it is read about
# once a minute; each fan's state is read on every poll.
DEVICE_LIST_EVERY = 60  # seconds
# Polls failing in a row before signing in again, in case the session expired with
# an error the cloud doesn't flag as one.
RELOGIN_AFTER_FAILURES = 3
OPTIMISTIC_WINDOW = 6  # seconds to trust a local write before the cloud catches up

MANUFACTURER = "Dream Maker"

# Device page model names, by the cloud's model code.
MODEL_NAMES: dict[str, str] = {"fan02-w": "Feel Fan Plus"}

# --- Cloud / wire-format property keys ---------------------------------------
# The fan's property names in the cloud's control and state messages.
KEY_POWER = "power"
KEY_MODE = "mode"
KEY_SPEED = "speed"
KEY_ROLL_ENABLE = "roll_enable"
KEY_ROLL_ANGLE = "roll_angle"
KEY_ROLL_CONTROL = "roll_control"
KEY_LIGHT = "light"
KEY_SOUND = "sound"
KEY_CHILD_LOCK = "child_lock"
KEY_POWER_DELAY = "power_delay"
KEY_TEMPERATURE = "temperature"
KEY_HUMIDITY = "humidity"
KEY_DEVICE_EXCEPTION = "deviceException"

# deviceException status word: a healthy device reports 0 (useException is 0 too);
# any non-zero value is a fault.
DEVICE_EXCEPTION_NORMAL = 0

# Fan modes: manual speed is honoured in every
# mode except Smart, where the device drives the speed itself.
MODE_DIRECT = 0
MODE_NATURAL = 1
MODE_SMART = 2
MODES: dict[int, str] = {
    MODE_DIRECT: "Direct",
    MODE_NATURAL: "Natural",
    MODE_SMART: "Smart",
}
MODE_NAME_TO_CODE: dict[str, int] = {name: code for code, name in MODES.items()}
MODE_SMART_NAME = MODES[MODE_SMART]

# Oscillation sweep-angle presets.
ANGLES = [30, 60, 90, 120, 140]

# Manual head-rotation nudge values (setDirection -> roll_control).
ROLL_LEFT = 1
ROLL_RIGHT = 2

# Speed is a 1..100 scale on this device family.
SPEED_MIN = 1
SPEED_MAX = 100

# The four speed "gears" the physical remote cycles through. The device accepts any
# 1..100 value; these map to the four front-panel LED buckets, offered as friendly
# presets alongside the slider.
SPEED_GEARS: dict[str, int] = {
    "Low": 1,
    "Medium": 35,
    "High": 70,
    "Max": 100,
}

# Off-timer (power_delay) range, in minutes.
TIMER_MIN = 0
TIMER_MAX = 480
TIMER_STEP = 30

# Which account devices this integration drives: the Dream Maker Feel Fan Plus family
# (Novita GreenFan F-3+, model fan02-w), which the cloud lists as type "fan" on the
# zeico_3.0.0 protocol. Other Dream Maker products (MQTT fans, heater-fans, air
# purifiers, dehumidifiers, heat pumps) use other protocols and are skipped.
SUPPORTED_DEVICE_TYPES = {"fan"}
SUPPORTED_PROTOCOLS = {"zeico_3.0.0"}
