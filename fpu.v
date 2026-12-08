timescale 1ns / 1ps

module fpu_controller (
    input wire clk,
    input wire reset_n,
    input wire [7:0] address,
    input wire [32:0] writedata,
    input wire write_n,
    output wire readdata,
    input wire read_n,
    output wire waitrequest,
    output wire irq
);


// submodules
add add_inst
( 
    .clk(clk),
    .areset(reset_n),
    .a(data_a_reg),
    .b(data_b_reg),
    .q(add_result)
)
    
endmodule