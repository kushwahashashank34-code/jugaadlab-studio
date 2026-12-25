/**
 * JugaadLab Studio v2 — Lab Components Catalog
 * Fixes v1's critical substring bug (e.g., "led" inside "OLED" / "controlled")
 * by using explicit word-boundary regexes + aliases.
 */

export const PARTS_CATALOG = [
  { id: "arduino-uno", label: "Arduino Uno / Nano", category: "mcu", voltage: "5V", currentMa: 45, costInr: 320, pattern: /\b(arduino|uno|nano|atmega328)\b/i },
  { id: "esp32", label: "ESP32 Wi-Fi + BLE", category: "mcu", voltage: "3.3V", currentMa: 160, costInr: 380, pattern: /\b(esp32|esp-?32|esp8266|nodemcu|wemos)\b/i },
  { id: "breadboard", label: "Breadboard + Jumper Wires", category: "proto", voltage: "Passive", currentMa: 0, costInr: 140, pattern: /\b(breadboard|jumper\s*wires?|dupont|perfboard)\b/i },
  { id: "ultrasonic", label: "Ultrasonic Sensor (HC-SR04)", category: "sensor", voltage: "5V", currentMa: 15, costInr: 95, pattern: /\b(ultrasonic|hc-?sr04|sonar|distance\s*sensor)\b/i },
  { id: "ir-sensor", label: "IR Proximity / Line Sensor", category: "sensor", voltage: "5V", currentMa: 20, costInr: 45, pattern: /\b(ir\s*(sensor|proximity|module|array|receiver)|infrared\s*sensor)\b/i },
  { id: "pir-sensor", label: "PIR Motion Sensor (HC-SR501)", category: "sensor", voltage: "5V", currentMa: 65, costInr: 90, pattern: /\b(pir|hc-?sr501|motion\s*sensor)\b/i },
  { id: "ldr", label: "LDR Light Sensor Module", category: "sensor", voltage: "5V", currentMa: 5, costInr: 30, pattern: /\b(ldr|photoresistor|light\s*sensor)\b/i },
  { id: "dht11", label: "DHT11 / DHT22 Temp & Humidity", category: "sensor", voltage: "3.3V/5V", currentMa: 2, costInr: 95, pattern: /\b(dht-?11|dht-?22|bme280|bmp280|temperature\s*(sensor|&))\b/i },
  { id: "soil-sensor", label: "Soil Moisture Sensor", category: "sensor", voltage: "5V", currentMa: 15, costInr: 65, pattern: /\b(soil\s*moisture|moisture\s*sensor|capacitive\s*soil)\b/i },
  { id: "rain-sensor", label: "Water Level / Rain Sensor", category: "sensor", voltage: "5V", currentMa: 15, costInr: 55, pattern: /\b(rain\s*sensor|water\s*level|float\s*switch)\b/i },
  { id: "gas-mq135", label: "MQ-2 / MQ-135 Gas & Air Sensor", category: "sensor", voltage: "5V", currentMa: 160, costInr: 145, pattern: /\b(mq-?135|mq-?2|mq-?5|mq-?7|gas\s*sensor|air\s*quality|smoke\s*sensor)\b/i },
  { id: "sound-sensor", label: "Sound / Mic Sensor (KY-037)", category: "sensor", voltage: "5V", currentMa: 10, costInr: 65, pattern: /\b(sound\s*sensor|mic(rophone)?\s*module|ky-?037|ky-?038)\b/i },
  { id: "flex-mpu", label: "Flex Sensor / MPU6050 IMU", category: "sensor", voltage: "3.3V/5V", currentMa: 5, costInr: 220, pattern: /\b(flex\s*sensor|mpu-?6050|gyro|accelerometer|imu)\b/i },
  { id: "rfid", label: "RFID RC522 Reader + Tags", category: "sensor", voltage: "3.3V", currentMa: 26, costInr: 165, pattern: /\b(rfid|rc-?522|nfc\s*reader)\b/i },
  { id: "flame-sensor", label: "Flame / Fire Sensor", category: "sensor", voltage: "5V", currentMa: 15, costInr: 55, pattern: /\b(flame\s*sensor|fire\s*sensor)\b/i },
  { id: "servo", label: "Servo Motor (SG90 / MG995)", category: "actuator", voltage: "5V", currentMa: 500, costInr: 110, pattern: /\b(servo|sg-?90|mg-?995|mg-?996r)\b/i },
  { id: "dc-motor-l298n", label: "DC Motors + L298N Driver", category: "actuator", voltage: "6-12V", currentMa: 800, costInr: 240, pattern: /\b(l298n|l293d|motor\s*driver|dc\s*motor|bo\s*motor)\b/i },
  { id: "pump", label: "Mini 5V DC Water Pump", category: "actuator", voltage: "5V", currentMa: 350, costInr: 115, pattern: /\b(water\s*pump|submersible\s*pump|mini\s*pump)\b/i },
  { id: "relay", label: "5V Relay Module (1/2 Ch)", category: "actuator", voltage: "5V", currentMa: 75, costInr: 65, pattern: /\b(relay(\s*module)?|optocoupler\s*relay)\b/i },
  { id: "oled", label: '0.96" OLED Display (I2C)', category: "display", voltage: "3.3V/5V", currentMa: 20, costInr: 195, pattern: /\b(oled|ssd1306|16x2\s*lcd|i2c\s*lcd|lcd\s*display)\b/i },
  { id: "buzzer", label: "Active / Passive Buzzer", category: "output", voltage: "5V", currentMa: 30, costInr: 25, pattern: /\b(buzzer|piezo|vibration\s*motor)\b/i },
  { id: "led-resistor", label: "LEDs + 220Ω Resistors", category: "output", voltage: "5V", currentMa: 20, costInr: 30, pattern: /\b(leds?|rgb\s*led|220\s*(?:Ω|ohms?)|resistors?)\b/i },
  { id: "pushbutton", label: "Tactile Pushbuttons", category: "input", voltage: "Passive", currentMa: 0, costInr: 20, pattern: /\b(push\s*buttons?|tactile\s*switch|emergency\s*stop)\b/i },
  { id: "bluetooth", label: "HC-05 / HC-06 Bluetooth", category: "comm", voltage: "5V", currentMa: 40, costInr: 245, pattern: /\b(hc-?05|hc-?06|bluetooth(\s*module)?)\b/i },
  { id: "gps", label: "GPS Module (NEO-6M)", category: "comm", voltage: "3.3V/5V", currentMa: 45, costInr: 360, pattern: /\b(neo-?6m|gps(\s*module)?)\b/i },
  { id: "solar-panel", label: "Mini Solar Panel (5-6V)", category: "power", voltage: "6V", currentMa: 0, costInr: 190, pattern: /\b(solar\s*panel|pv\s*cell)\b/i },
  { id: "battery", label: "Power Bank / 18650 Li-ion", category: "power", voltage: "5V-7.4V", currentMa: 0, costInr: 250, pattern: /\b(power\s*bank|18650|li-?ion|9v\s*battery|aa\s*battery|external\s*battery|lipo)\b/i },
  { id: "voltage-divider", label: "1kΩ + 2kΩ Resistors (Level Shift)", category: "safety", voltage: "Passive", currentMa: 0, costInr: 15, pattern: /\b(voltage\s*divider|level\s*shifter|1k\s*\+\s*2k)\b/i },
];

export const DEFAULT_OWNED_PARTS = ["arduino-uno", "breadboard", "led-resistor", "buzzer", "pushbutton"];

export const PART_BY_ID = Object.fromEntries(PARTS_CATALOG.map((p) => [p.id, p]));
