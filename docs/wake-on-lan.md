# Wake a Windows PC

Open **Fleet**, select an offline computer and choose **Wake**. Only administrators see this control.
The Hub asks up to three online PCs on the same local network to broadcast a Wake-on-LAN packet, so the
Hub itself can run anywhere. Clients with an open [event stream](device-events.md) send it right away, others within 30 seconds.
A PC that was just turned off counts as offline after about 10 seconds, or 75 seconds without an event stream.

Wake-on-LAN has no reply. **PC came online** means that the computer checked in after the request.
If that doesn't happen within five minutes, the Hub reports a failure and you can try again.

## Requirements

- The computer runs a client that reports its network adapter and has sent its inventory at least once.
  Its **MAC address** then appears under **Overview → Management**.
- At least one other PC with such a client is online on the same local network.
- Wake-on-LAN is enabled in the firmware and in the network adapter settings of the computer. Windows Fast
  Startup often prevents waking after a shutdown. Waking over Wi-Fi rarely works.

Deploy the Hub with migration `0004_wake_on_lan` before the updated client. Older clients keep working, but
they can't be woken and don't send packets for others.

## How the Hub chooses the senders

Two computers are on the same network when they report the same subnet and the same MAC address of the default
gateway. The gateway distinguishes sites that use the same private range. If either computer couldn't resolve
its gateway, the subnet alone decides. Computers with a confirmed gateway are chosen first.

The client reports one connected Ethernet or Wi-Fi adapter with a default gateway. It prefers physical adapters
over virtual ones and wired adapters over Wi-Fi. A laptop that last reported from Wi-Fi is stored with its Wi-Fi address.

## Device protocol

Inventory (`PATCH /computer/hardware-sync`) accepts an optional `network` object. `gateway_mac` is optional.
Omitting `network` preserves the previous values.

```json
{"network":{"mac":"00:00:5e:00:53:01","subnet":"192.168.1.0/24","gateway_mac":"00:00:5e:00:53:fe"}}
```

The sending PCs receive a `WAKE` task from `GET /tasks` with the MAC address of the computer to wake.

```json
{"tasks":[{"id":"example","created_at":1780000000000,"status":"PENDING","task":"WAKE","task_data":{"mac":"00:00:5e:00:53:01"}}]}
```

The client claims and reports the task like a [power action](power-actions.md#device-protocol). It sends the magic
packet to UDP port 9 at the broadcast address of every connected IPv4 subnet. One poll handles all waiting `WAKE`
tasks before a restart or shutdown. Unclaimed tasks expire after five minutes.

The dashboard uses `POST /api/admin/tasks/wake` with `{"computerId":"…"}` and reads the latest request with
`GET /api/admin/tasks/wake/{computerId}`.
