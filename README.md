# Liminal Labs — Stimulation Console

A research-console **prototype**, not a hardware controller. Three modes:
Basic, Standard and Advanced. No real device, safety enforcement, validated
calibration, or secure authentication. Do not enter credentials or patient data.
The repository and Vercel demo are public.

## Public static demo

Open index.html in a browser or deploy the repository root as a static Vercel
project. Demo login: liminal / liminal. No dependencies or network device access.
Frontend assets are under frontend/. All output is illustrative.

## Local Python mock

Python 3.11 or newer. From the repository root:

```sh
python -m venv .venv
# Activate the virtual environment (Windows: .venv\Scripts\activate)
# macOS/Linux: source .venv/bin/activate
python -m pip install -r requirements.txt
python -m backend
```

Open http://127.0.0.1:8000 (the server selects local mock mode). The same UI
uses the Python controller for estimates, commands and run telemetry. API
documentation: http://127.0.0.1:8000/docs. The local server intentionally binds
only to loopback; do not expose it on a network. The mock does not access USB,
BLE, any serial port or the ultrasound IC.

## Tests

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

Read docs/architecture.md and docs/device_interface.md before implementing
a Nordic adapter. Real firmware interfaces and calibration are not included.
