# EBAZ4205 Pinout

## 1. Main board pinout

### 1.1 PL pinout

#### 1.1.1 LED

| LED   | Pin |
|-------|-----|
| GREEN | W13 |
| RED   | W14 |

#### 1.1.2 ETHERNET

PHY: IP101GA (10/100 Mbps), MII interface, PL bank 34, LVCMOS33.
The PHY is NOT on PS MIO. Enable ENET0 in the PS with I/O = EMIO (GMII) and MDIO = EMIO.

| Signal    | Pin                          |
|-----------|------------------------------|
| RX_CLK    | U14                          |
| TX_CLK    | U15                          |
| RXD0      | Y16                          |
| RXD1      | V16                          |
| RXD2      | V17                          |
| RXD3      | Y17                          |
| RX_DV     | W16                          |
| TX_EN     | W19                          |
| TXD0      | W18                          |
| TXD1      | Y18                          |
| TXD2      | V18                          |
| TXD3      | Y19                          |
| MDC       | W15                          |
| MDIO      | Y14                          |
| PHY clock | U18 (25 MHz, from FCLK_CLK3) |

COL, CRS, RX_ER and RST_N are not routed to the PL.

Constraints: [ebaz4205_main.xdc](ebaz4205_main.xdc)

### 1.2 PS pinout

#### 1.2.1 UART_1

| Signal | Pin   |
|--------|-------|
| TX     | MIO24 |
| RX     | MIO25 |

#### 1.2.2 FLASH

NAND flash, 128 MB, on PS MIO.
Pins: TBD (check the Zynq_IO sheet of the schematic).

#### 1.2.3 SD

- SD0 on MIO40..45: CLK = MIO40, CMD = MIO41, DAT0..3 = MIO42..45
- Card detect: MIO34 (verify against schematic)
- TF socket is not populated by default (solder it)
- Boot from SD: move R2584 to R2577

## 2. External board constraints

Constraints are in [ebaz4205_external.xdc](ebaz4205_external.xdc).
All pins are LVCMOS33 except HDMI, which is TMDS_33.

Main board constraints (LED, Ethernet) are in [ebaz4205_main.xdc](ebaz4205_main.xdc).

### 2.1 LED

| Signal | Pin |
|--------|-----|
| LED1   | H18 |
| LED2   | K17 |
| LED3   | E19 |

### 2.2 KEY

| Signal | Pin |
|--------|-----|
| KEY1   | T19 |
| KEY2   | P19 |
| KEY3   | U20 |
| KEY4   | U19 |
| KEY5   | V20 |

### 2.3 BUZZER

| Signal | Pin |
|--------|-----|
| BUZZER | D18 |

### 2.4 UART (PL)

| Signal  | Pin |
|---------|-----|
| UART_TX | H17 |
| UART_RX | H16 |

### 2.5 HDMI (TMDS_33)

| Signal       | Pin |
|--------------|-----|
| HDMI_DATA0_P | D19 |
| HDMI_DATA0_N | D20 |
| HDMI_DATA1_P | C20 |
| HDMI_DATA1_N | B20 |
| HDMI_DATA2_P | B19 |
| HDMI_DATA2_N | A20 |
| HDMI_CLK_P   | F19 |
| HDMI_CLK_N   | F20 |

### 2.6 LCD

| Signal  | Pin |
|---------|-----|
| LCD_CS  | T20 |
| LCD_DC  | R18 |
| LCD_SCL | R19 |
| LCD_SDA | P20 |
| LCD_RES | N17 |

### 2.7 J1

| Signal | Pin | Signal | Pin |
|--------|-----|--------|-----|
| J1_0   | K18 | J1_9   | L19 |
| J1_1   | J18 | J1_10  | L17 |
| J1_2   | G19 | J1_11  | L16 |
| J1_3   | G20 | J1_12  | M20 |
| J1_4   | J20 | J1_13  | M18 |
| J1_5   | H20 | J1_14  | M19 |
| J1_6   | K19 | J1_15  | N20 |
| J1_7   | J19 | J1_16  | P18 |
| J1_8   | L20 | J1_17  | M17 |
