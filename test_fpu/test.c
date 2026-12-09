#include "system.h"
#include "includes.h"
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <fcntl.h>
#include <unistd.h>

fpu_controller_typedef fp;
FPU_CONTROLLER(FP_0_,fp);

void InitTask(void *p_arg);
void uart_task(void *p_arg);

// Frame format, both directions (little-endian, matches compare.py):
//   PC -> device : MAGIC(4) | index uint32(4) | x double(8) | check uint32(4)
//                  check = index ^ low 32 bits of x ^ high 32 bits of x
//   device -> PC : MAGIC(4) | index uint32(4) | result double(8)
static const uint8_t FRAME_MAGIC[4] = { 0xA5, 0x5A, 0xC3, 0x3C };

// Block until exactly "length" bytes arrive. Return 0 on success, -1 on error.
static int read_all(int fd, void *data, size_t length)
{
    uint8_t *bytes = (uint8_t *)data;
    size_t received = 0;

    while (received < length)
    {
        int n = read(fd, bytes + received, length - received);
        if (n <= 0)
        {
            return -1;
        }
        received += (size_t)n;
    }
    return 0;
}

// Queue all "length" bytes for transmission. Stop early only on a write error.
static void write_all(int fd, const void *data, size_t length)
{
    const uint8_t *bytes = (const uint8_t *)data;
    size_t sent = 0;

    while (sent < length)
    {
        int32_t n = write(fd, bytes + sent, length - sent);
        if (n > 0)
        {
            sent += (size_t)n;
        }
        else
        {
            break;
        }
    }
}

// Discard bytes until the 4-byte magic has been received. Return 0 when found, -1 on error.
static int wait_magic(int fd)
{
    uint8_t window[4] = { 0, 0, 0, 0 };
    uint8_t b;

    while (1)
    {
        if (read_all(fd, &b, 1) != 0)
        {
            return -1;
        }
        // Shift the last 4 received bytes and compare them with the magic
        window[0] = window[1];
        window[1] = window[2];
        window[2] = window[3];
        window[3] = b;
        if (memcmp(window, FRAME_MAGIC, sizeof(FRAME_MAGIC)) == 0)
        {
            return 0;
        }
    }
}

// Read one input frame after the magic. Return 0 if it arrived intact, -1 otherwise.
static int read_input(int fd, uint32_t *index, double *x)
{
    uint8_t body[16];        // index(4) | x(8) | check(4)
    uint32_t words[4];

    if (wait_magic(fd) != 0)
    {
        return -1;
    }
    if (read_all(fd, body, sizeof(body)) != 0)
    {
        return -1;
    }
    memcpy(words, body, sizeof(body));               // words: index, x low, x high, check
    if ((words[0] ^ words[1] ^ words[2]) != words[3])
    {
        return -1;                                   // bytes lost or corrupted: drop this frame
    }
    *index = words[0];
    memcpy(x, &body[4], sizeof(*x));
    return 0;
}

// Send one result frame in a single write so it cannot be split by other output.
static void send_result(int fd, uint32_t index, double result)
{
    uint8_t frame[16];

    memcpy(&frame[0], FRAME_MAGIC, 4);
    memcpy(&frame[4], &index, 4);                    // Nios II is little-endian, matches "<I"
    memcpy(&frame[8], &result, 8);                   // raw IEEE bits, matches "<d"
    write_all(fd, frame, sizeof(frame));
}

void main()
{
    OSInit();
    OSTaskCreateExt(InitTask,....);
    OSStart();
}

void InitTask(void *p_arg)
{
    OSTaskCreate(uart_task, ...);
    OSTaskDel(OS_PRIO_SELF);
}

void uart_task(void *p_arg)
{
    int fd = open(UART_4_NAME, O_RDWR);
    uint32_t index;
    double x;
    double result;

    // Stop this task if the UART cannot be opened
    if (fd < 0)
    {
        OSTaskDel(OS_PRIO_SELF);
    }

    while (1)
    {
        // A broken frame gets no reply, so compare.py reports its index as missing
        if (read_input(fd, &index, &x) == 0)
        {
            result = fp_sqrt(x);
            send_result(fd, index, result);
        }
    }
}