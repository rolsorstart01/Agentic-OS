"""Safe terminal execution — argv array only, no shell expansion, 30s timeout."""
import asyncio
from tools.registry import register

TIMEOUT_SECONDS = 30
BLOCKED_EXECUTABLES = {"rm", "sudo", "su", "chmod", "chown", "dd", "mkfs", "fdisk"}


@register("run_terminal")
async def run_terminal(command: list[str], cwd: str | None = None) -> dict:
    if not command:
        raise ValueError("Command array must not be empty")

    executable = command[0].split("/")[-1].split("\\")[-1]
    if executable in BLOCKED_EXECUTABLES:
        raise PermissionError(
            f"Execution of '{executable}' is blocked. Request user confirmation first."
        )

    try:
        proc = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=cwd,
            # No shell=True — prevents shell injection
        )
        stdout, stderr = await asyncio.wait_for(
            proc.communicate(), timeout=TIMEOUT_SECONDS
        )
        return {
            "exit_code": proc.returncode,
            "stdout": stdout.decode("utf-8", errors="replace"),
            "stderr": stderr.decode("utf-8", errors="replace"),
            "timed_out": False,
        }
    except asyncio.TimeoutError:
        proc.kill()
        return {
            "exit_code": -1,
            "stdout": "",
            "stderr": f"Command timed out after {TIMEOUT_SECONDS}s",
            "timed_out": True,
        }
