# Nordic nRF integration handoff — host-side contract v1

The Python ABC in backend/devices/interface.py defines the **host interface,
not the MCU packet format**. The first implementation is MockDevice. The exact
nRF part, SDK, transport, board and firmware version have not been specified.
Do not infer register addresses, pin assignments, BLE UUIDs or actual limits
from this demo.

## Required inputs from firmware and hardware engineers

| Area | Deliverable |
| --- | --- |
| Identity | Exact MCU/board, chip count, serial, firmware version, boot/reset state |
| Transport | USB CDC/serial or BLE choice; framing, discovery, MTU, byte order, checksum and reconnect rules |
| Command map | Versioned commands for capability query, configuration, protocol upload/readback, arm/start, pause/resume, stop, status and faults |
| Timing | Supported resolution for PRF, pulse width, sonication, ISI, phase transitions, device clock; timestamp wrap and synchronization |
| Telemetry | Device timestamps/sequence, state, accepted voltage, frequency, duty, focal coordinates/config ID, temperature, current, battery, sensor validity and error codes |
| Beamforming | Coordinate frame, origin, element/array mapping, delay/phase limits, focus/sweep commands and firmware capabilities |
| Calibration | Measured device-specific hydrophone data, frequency/voltage/output transfer function, uncertainty, calibration ID and valid operating envelope |
| Safety | Firmware-controlled hard interlocks, watchdog, disconnect behavior, thermal/electrical limits, explicit abort, power-on defaults and fault recovery |

## Command and state semantics

- Configure returns the accepted settings (or an error), never just a copy of
  requested values for physical hardware. Upload returns the accepted protocol.
- Start returns an acknowledged run ID only after firmware confirms execution.
  Do not auto-retry a start after an ambiguous acknowledgement. Resolve actual
  MCU state first. Pause/resume/stop require that run ID; stop is idempotent for
  the same run and should map to an independently safe hardware abort.
- MCU owns pulse timing, protocol execution, actual state, fault detection and
  hard limits. GUI scheduling, polling, network delays and animation may never
  determine physical acoustic output. A host timeout means unknown, not stopped.
- Establish firmware capabilities and compatible protocol version before
  accepting configuration. Handle missing/invalid telemetry as unavailable.
- Use explicit source and timestamps; do not represent pressure setpoint,
  modeled in-tissue pressure, or modeled heating as sensor readings.
- Design and validate command acknowledgement, watchdog, loss of transport,
  reset, stale packets, duplicate messages, partial writes, timeouts, fault
  recovery and state transitions with the firmware team.
- The mock has no real arming or safety enforcement. Extend the interface with
  explicit firmware arm/disarm and verified safety state before physical
  integration; do not connect its present run flow directly to an ultrasound IC.
- Implement the Nordic adapter and actual calibration in a private repository.
  The controller accepts any DeviceInterface implementation via
  create_app(Controller(adapter)). Implement check_ready() to verify firmware
  readiness and interlocks before and after configuration. The default fails
  closed. The shipped browser bridge remains mock-only pending physical
  telemetry and session-control integration.

## Host API (local only)

OpenAPI at /docs; versioned endpoints at /api/v1. JSON uses physical-unit
field names. POST requires X-Liminal-Local: 1 and same origin when present.
GET info, GET snapshot, POST estimate, POST runs (configure/upload/start),
POST runs/{run_id}/command with pause/resume/stop, POST mock/fault.
The endpoints are development interfaces, not the MCU protocol.
