"""Loopback-only API, serving the same UI with the Python mock adapter.

No authentication or patient data handling. Do not expose this development
server to a network, or replace its mock with real hardware without completing
the transport, safety, and validation work in docs/device_interface.md.
"""
from pathlib import Path
from math import isfinite
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from backend.controller import Controller
from backend.devices.mock_device import MockDevice
from backend.devices.interface import DeviceError
from backend.models.contracts import RunRequest, Command, FaultRequest

ROOT = Path(__file__).resolve().parents[1]
def create_app(controller: Controller | None = None) -> FastAPI:
    controller = controller or Controller(MockDevice())
    app = FastAPI(title="Liminal Stimulation Console — mock API", version="1.0.0")
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1","localhost","[::1]","testserver"])
    app.mount("/frontend", StaticFiles(directory=ROOT/"frontend"), name="frontend")

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        if request.client and request.client.host not in ("127.0.0.1","::1","localhost","testclient"):
            return JSONResponse({"detail":"Loopback only."}, status_code=403)
        if request.url.path.startswith("/api/") and request.method != "GET":
            origin = request.headers.get("origin")
            expected = f"{request.url.scheme}://{request.headers.get('host')}"
            if request.headers.get("x-liminal-local") != "1" or (origin and origin != expected):
                return JSONResponse({"detail":"Same-origin local API request required."}, status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(DeviceError)
    async def device_error(request: Request, exc: DeviceError):
        return JSONResponse({"detail":str(exc)}, status_code=409)

    @app.get("/")
    def index(request: Request):
        if request.query_params.get("backend") != "local":
            return RedirectResponse("/?backend=local")
        return FileResponse(ROOT/"index.html")

    @app.get("/api/v1/info")
    def info():
        capabilities = controller.device.get_capabilities()
        return {"schema_version":1, "backend":"python-mock" if capabilities.get("source") == "simulated" else "python-device",
                "hardware_connected":controller.device.get_status().get("hardware_connected", False),
                "capabilities":capabilities}

    @app.get("/api/v1/snapshot")
    def snapshot():
        return controller.snapshot()

    @app.post("/api/v1/estimate")
    def calculate(request: RunRequest):
        try:
            return controller.estimate(request)
        except (OverflowError, ZeroDivisionError, ValueError):
            raise HTTPException(422, "Settings exceed the illustrative model's numeric range.")

    @app.post("/api/v1/runs")
    def start(request: RunRequest):
        try:
            return controller.start(request)
        except (OverflowError, ZeroDivisionError, ValueError):
            raise HTTPException(422, "Settings exceed the illustrative model's numeric range.")

    @app.post("/api/v1/runs/{run_id}/command")
    def command(run_id: str, command: Command):
        return controller.command(run_id, command.action)

    @app.post("/api/v1/mock/fault")
    def fault(request: FaultRequest):
        return controller.inject_fault(request.enabled)

    return app

app = create_app()
