# Console architecture

**Two development runtimes; no real hardware integration yet.**

- Public Vercel: static HTML/CSS/JavaScript demo. No API requests to a device.
- Local: the same frontend, a loopback-only Python API, a controller, and an in-process MockDevice. Host code does not perform acoustic pulsing.

```text
UI -> device.js (adapter and unit conversion)
   -> browser mock (public) OR Python API (local)
   -> Controller -> DeviceInterface -> MockDevice
                                  -> future Nordic adapter (not implemented)
```

The Python model is the reference for local estimates and all accepted mock runs.
Pending or invalid local input can show a labelled browser preview. The browser has an
illustrative model fallback so the public demo runs without a server; parity
tests are important until the static fallback is generated from Python.
The homogeneous demo model assumes target pressure is achievable, but has no
measured voltage-pressure calibration, actual device thermal model, layered
anatomy, or closed-loop measurement. It must not be used to select clinical
or hardware operating limits.

The frontend uses the same canonical configuration for all three modes.
Basic maps to one sonication; Standard/Advanced map to baseline, stimulation,
recovery, repetitions. UI minutes, kHz, percent, MPa/kPa and Celsius/Fahrenheit
are normalized once at the adapter boundary. The local mock runs in real time;
the public browser demo may use accelerated presentation timing.

The API exposes separate requested, accepted, model_estimated,
simulated_telemetry, and device_reported fields. Mock acceptance is not
hardware acknowledgement. Missing physical telemetry is null, never generated.
The Python controller serializes commands and uses run IDs; the local frontend
polls status during runs. Communication failures are marked as unknown/stale;
there is no automatic retry of an ambiguous start. A future Nordic adapter will be the sole device
transport boundary; packet format and firmware protocol remain undecided.

Run state is held in memory. A server restart loses the mock session. The API
is intentionally restricted to loopback and no real device is available.
The demo login is not authentication. No patient data, secrets, or private
calibration should be committed to this public repository.

The controller accepts any DeviceInterface via create_app(Controller(adapter)).
The default is MockDevice. Readiness is checked before configuration and start.
The current browser bridge remains mock-only pending hardware integration.
