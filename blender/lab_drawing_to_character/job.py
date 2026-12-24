# SPDX-License-Identifier: GPL-3.0-or-later
"""Asks Figure Lab, a separate program on this computer, to turn drawings into a rigged .glb. No Blender in here."""
import json
import os
import queue
import shutil
import subprocess
import sys
import tempfile
import threading

PLACES = {
    "darwin": ["/Applications/Figure Lab.app", "~/Applications/Figure Lab.app"],
    "win32": ["%LOCALAPPDATA%/Programs/Figure Lab/Figure Lab.exe", "%PROGRAMFILES%/Figure Lab/Figure Lab.exe"],
}


def find_app(chosen=""):
    """The program to run, as the start of a command, or None"""
    for p in [chosen] if chosen else PLACES.get(sys.platform, []):
        p = os.path.abspath(os.path.expanduser(os.path.expandvars(p)))
        if p.endswith(".app"):
            p = os.path.join(p, "Contents", "MacOS", "Figure Lab")
        if os.path.isfile(p):
            return [p]
    return None


def has_local_ai():
    return os.path.isdir(os.path.expanduser("~/FigureLab-LocalAI"))


class Job:
    """One character being made. Look at .status and .result now and then; nothing here waits."""

    def __init__(self, command, spec):
        self.dir = tempfile.mkdtemp(prefix="lab-character-")
        spec = {**spec, "out": os.path.join(self.dir, "character.glb")}
        path = os.path.join(self.dir, "job.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(spec, f)
        self.status, self.result, self.answered = "Starting Figure Lab", None, False
        self.lines = queue.SimpleQueue()
        self.p = subprocess.Popen([*command, "--job=" + path], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        for line in self.p.stdout:
            self.lines.put(line)
        self.lines.put(None)

    def poll(self):
        while self.result is None and not self.lines.empty():
            line = self.lines.get()
            if line is None:
                self.result = {"ok": False, "error": "Figure Lab closed before it finished" if self.answered else "This Figure Lab can't be asked from Blender yet. It needs version 0.3 or newer"}
                break
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if isinstance(d, dict) and "status" in d:
                self.status, self.answered = str(d["status"]), True
            elif isinstance(d, dict) and "ok" in d:
                self.result = d
        return self.result

    def clear(self):
        """Wait for the program to let go, then delete the job's folder"""
        try:
            self.p.wait(10)
        except subprocess.TimeoutExpired:
            self.p.kill()
        shutil.rmtree(self.dir, ignore_errors=True)

    def stop(self, why="Stopped"):
        if self.p.poll() is None:
            self.p.terminate()
        self.result = self.result or {"ok": False, "error": why}
