"""Windows child ownership for #3396; no production entry point.

A supervisor must own the venv launcher *and* its descendant listener.
Create the process suspended, bind it to a private job, then resume.
Never adopt a process found on a port. The job is deliberately not
KILL_ON_JOB_CLOSE: an unexpected supervisor exit must not kill live work.
An orphan must be reconciled before any later start.
"""
import ctypes
from ctypes import wintypes
import os
import subprocess
import time
import _winapi
import msvcrt

kernel = ctypes.WinDLL("kernel32", use_last_error=True)

def bind(name, result, *args):
    fn = getattr(kernel, name)
    fn.restype = result
    fn.argtypes = args
    return fn

create_job = bind("CreateJobObjectW", wintypes.HANDLE, ctypes.c_void_p, wintypes.LPCWSTR)
assign_job = bind("AssignProcessToJobObject", wintypes.BOOL, wintypes.HANDLE, wintypes.HANDLE)
is_in_job = bind("IsProcessInJob", wintypes.BOOL, wintypes.HANDLE, wintypes.HANDLE, ctypes.POINTER(wintypes.BOOL))
resume_thread = bind("ResumeThread", wintypes.DWORD, wintypes.HANDLE)
terminate_job = bind("TerminateJobObject", wintypes.BOOL, wintypes.HANDLE, wintypes.UINT)
open_process = bind("OpenProcess", wintypes.HANDLE, wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
get_pid = bind("GetProcessId", wintypes.DWORD, wintypes.HANDLE)
close_handle = bind("CloseHandle", wintypes.BOOL, wintypes.HANDLE)
class BasicAccounting(ctypes.Structure):
    _fields_ = [
        ("TotalUserTime", ctypes.c_longlong), ("TotalKernelTime", ctypes.c_longlong),
        ("ThisPeriodTotalUserTime", ctypes.c_longlong), ("ThisPeriodTotalKernelTime", ctypes.c_longlong),
        ("TotalPageFaultCount", wintypes.DWORD), ("TotalProcesses", wintypes.DWORD),
        ("ActiveProcesses", wintypes.DWORD), ("TotalTerminatedProcesses", wintypes.DWORD),
    ]

query_job = bind("QueryInformationJobObject", wintypes.BOOL, wintypes.HANDLE,
                 ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD))
QUERY_SYNC = 0x1000 | 0x00100000
WAIT_TIMEOUT = 258

def require(value):
    if not value:
        raise ctypes.WinError(ctypes.get_last_error())
    return value

class DrainBecameBusy(RuntimeError):
    """Positive busy observation before any termination call."""


class OwnedJob:
    """Own one process tree; caller supplies fixed, verified launch configuration.

    No user-supplied PID may cause termination. A listener handle can be
    retained only after membership in this exact anonymous job is proven.
    This primitive is not itself an authentication or workload-drain gate.
    """

    def __init__(self, argv, cwd, env, log_path):
        self.job = require(create_job(None, None))
        self.root = None
        self.listener = None
        self.root_pid = None
        self.listener_pid = None
        thread = None
        assigned = False
        try:
            with open(os.devnull, "rb") as inp, open(log_path, "ab", buffering=0) as log:
                handles = [msvcrt.get_osfhandle(inp.fileno()), msvcrt.get_osfhandle(log.fileno())]
                info = subprocess.STARTUPINFO()
                info.dwFlags |= subprocess.STARTF_USESTDHANDLES
                info.hStdInput, info.hStdOutput, info.hStdError = handles[0], handles[1], handles[1]
                info.lpAttributeList = {"handle_list": handles}
                try:
                    for handle in handles:
                        os.set_handle_inheritable(handle, True)
                    self.root, thread, self.root_pid, _ = _winapi.CreateProcess(
                        os.fspath(argv[0]), subprocess.list2cmdline(argv), None, None,
                        True, 0x00000004 | subprocess.CREATE_NO_WINDOW,
                        env, os.fspath(cwd), info
                    )
                finally:
                    for handle in handles:
                        os.set_handle_inheritable(handle, False)
            require(assign_job(self.job, self.root))
            assigned = True
            if resume_thread(thread) != 1:
                raise RuntimeError("suspended child did not resume exactly once")
        except BaseException:
            # This child has not successfully started; never touch another job.
            try:
                if self.root is not None:
                    if assigned:
                        require(terminate_job(self.job, 1))
                    else:
                        _winapi.TerminateProcess(self.root, 1)
            finally:
                self.close()
            raise
        finally:
            if thread is not None:
                _winapi.CloseHandle(thread)

    def empty(self):
        accounting = BasicAccounting()
        require(query_job(self.job, 1, ctypes.byref(accounting),
                          ctypes.sizeof(accounting), None))
        return accounting.ActiveProcesses == 0

    def _member(self, handle):
        member = wintypes.BOOL()
        require(is_in_job(handle, self.job, ctypes.byref(member)))
        return bool(member.value)

    @staticmethod
    def _alive(handle):
        return handle is not None and _winapi.WaitForSingleObject(handle, 0) == WAIT_TIMEOUT

    def bind_listener(self, pid):
        if self.listener is not None:
            raise RuntimeError("listener identity already bound")
        if not self._alive(self.root):
            raise RuntimeError("launcher exited before ownership verification")
        handle = require(open_process(QUERY_SYNC, False, pid))
        try:
            if not self._member(handle) or not self._alive(handle) or get_pid(handle) != pid:
                raise RuntimeError("listener is not a live member of the owned job")
            self.listener, self.listener_pid = handle, pid
            handle = None
        finally:
            if handle is not None:
                require(close_handle(handle))

    def owns_listener(self, pid):
        return (self.listener is not None and pid == self.listener_pid
                and self._alive(self.root) and self._alive(self.listener)
                and get_pid(self.listener) == pid and self._member(self.listener))

    def stop_drained(self, observe_listener, verify_drain):
        """Stop only the owned job after a fresh positive drain and port proof.

        The caller must hold the exclusive deployment fence and an authenticated
        admission lease across this call; a snapshot alone is insufficient.
        """
        if not self.owns_listener(observe_listener()):
            raise RuntimeError("listener ownership unverified")
        drained = verify_drain()
        if drained is False:
            # No termination has been attempted. This precise condition
            # may be retried under the original authenticated drain lease.
            raise DrainBecameBusy("workload became busy before termination")
        if drained is not True:
            raise RuntimeError("workload drain unverified")
        if not self.owns_listener(observe_listener()):
            raise RuntimeError("listener identity changed during drain")
        require(terminate_job(self.job, 0))
        for handle in (self.listener, self.root):
            if _winapi.WaitForSingleObject(handle, 15000) != 0:
                raise RuntimeError("owned process exit unverified")
        deadline = time.monotonic() + 15
        while not self.empty() and time.monotonic() < deadline:
            time.sleep(.1)
        if not self.empty():
            raise RuntimeError("owned job descendants still active; no restart")
        if observe_listener() is not None:
            raise RuntimeError("port not released; no restart")

    def close(self):
        # Releasing handles does not terminate an active child. Do not infer
        # permission to start a replacement after supervisor failure.
        if self.listener is not None:
            require(close_handle(self.listener))
            self.listener = None
        if self.root is not None:
            _winapi.CloseHandle(self.root)
            self.root = None
        if self.job is not None:
            require(close_handle(self.job))
            self.job = None
