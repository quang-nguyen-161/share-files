#include "system.h"
#include "includes.h"
#include <stdint.h>
#include <stddef.h>
#include <fcntl.h>
#include <unistd.h>

fpu_controller_typedef fp;
FPU_CONTROLLER(FP_0_,fp);

void InitTask(void *p_arg);
void uart_task(void *p_arg);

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
    double x;
    double result;

    // Stop this task if the UART cannot be opened
    if (fd < 0)
    {
        OSTaskDel(OS_PRIO_SELF);
    }

    while (1)
    {
        // The PC sends little-endian doubles, which matches the memory layout
        if (read_all(fd, &x, sizeof(x)) == 0)
        {
            result = fp_sqrt(x);
            write_all(fd, &result, sizeof(result));   // The PC logs these bytes
        }
    }
}