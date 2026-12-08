## ebaz4205_main.xdc
## Main board constraints for EBAZ4205 (xc7z010clg400-1)
## Port names match the default names Vivado generates when the PS ENET0
## EMIO interface and MDIO are made external. Rename here if yours differ.

# ---------------------------------------------------------------------------
# LED
# ---------------------------------------------------------------------------
set_property PACKAGE_PIN W14 [get_ports RED_LED]
set_property IOSTANDARD LVCMOS33 [get_ports RED_LED]

set_property PACKAGE_PIN W13 [get_ports GREEN_LED]
set_property IOSTANDARD LVCMOS33 [get_ports GREEN_LED]

# ---------------------------------------------------------------------------
# Ethernet PHY IP101GA (10/100 Mbps, e, PL bank 34, via PS ENET0 EMIO)
# PS config: ENET0 -> EMIO, MDIO -> EMIO.
# COL, CRS, RX_ER and RST_N are not routed to the PL.
# ---------------------------------------------------------------------------

# 25 MHz clock to the PHY (enable FCLK_CLK3 = 25 MHz in the PS)
set_property PACKAGE_PIN U18 [get_ports FCLK_CLK3_0]
set_property IOSTANDARD LVCMOS33 [get_ports FCLK_CLK3_0]

# MII receive
set_property PACKAGE_PIN U14 [get_ports ENET0_GMII_RX_CLK_0]
set_property PACKAGE_PIN W16 [get_ports ENET0_GMII_RX_DV_0]
set_property PACKAGE_PIN Y16 [get_ports {ENET0_GMII_RXD_0[0]}]
set_property PACKAGE_PIN V16 [get_ports {ENET0_GMII_RXD_0[1]}]
set_property PACKAGE_PIN V17 [get_ports {ENET0_GMII_RXD_0[2]}]
set_property PACKAGE_PIN Y17 [get_ports {ENET0_GMII_RXD_0[3]}]

# MII transmit
set_property PACKAGE_PIN U15 [get_ports ENET0_GMII_TX_CLK_0]
set_property PACKAGE_PIN W19 [get_ports {ENET0_GMII_TX_EN_0[0]}]
set_property PACKAGE_PIN W18 [get_ports {ENET0_GMII_TXD_0[0]}]
set_property PACKAGE_PIN Y18 [get_ports {ENET0_GMII_TXD_0[1]}]
set_property PACKAGE_PIN V18 [get_ports {ENET0_GMII_TXD_0[2]}]
set_property PACKAGE_PIN Y19 [get_ports {ENET0_GMII_TXD_0[3]}]

# MDIO
set_property PACKAGE_PIN W15 [get_ports MDIO_ETHERNET_0_0_mdc]
set_property PACKAGE_PIN Y14 [get_ports MDIO_ETHERNET_0_0_mdio_io]

set_property IOSTANDARD LVCMOS33 [get_ports ENET0_GMII_RX_CLK_0]
set_property IOSTANDARD LVCMOS33 [get_ports ENET0_GMII_RX_DV_0]
set_property IOSTANDARD LVCMOS33 [get_ports {ENET0_GMII_RXD_0[*]}]
set_property IOSTANDARD LVCMOS33 [get_ports ENET0_GMII_TX_CLK_0]
set_property IOSTANDARD LVCMOS33 [get_ports {ENET0_GMII_TX_EN_0[*]}]
set_property IOSTANDARD LVCMOS33 [get_ports {ENET0_GMII_TXD_0[*]}]
set_property IOSTANDARD LVCMOS33 [get_ports MDIO_ETHERNET_0_0_mdc]
set_property IOSTANDARD LVCMOS33 [get_ports MDIO_ETHERNET_0_0_mdio_io]

# MII clocks are 25 MHz at 100 Mbps
create_clock -period 40.000 -name eth_rx_clk [get_ports ENET0_GMII_RX_CLK_0]
create_clock -period 40.000 -name eth_tx_clk [get_ports ENET0_GMII_TX_CLK_0]
