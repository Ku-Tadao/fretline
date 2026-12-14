"""RAM and the GPU DirectML will use, from Windows APIs through ctypes. No extra packages."""
import ctypes
from ctypes import wintypes

GB = 1024**3


class MemoryStatus(ctypes.Structure):
    _fields_ = [('length', wintypes.DWORD), ('load', wintypes.DWORD), ('total', ctypes.c_uint64),
                ('available', ctypes.c_uint64), ('page_total', ctypes.c_uint64), ('page_free', ctypes.c_uint64),
                ('virtual_total', ctypes.c_uint64), ('virtual_free', ctypes.c_uint64), ('extended', ctypes.c_uint64)]


class AdapterDesc(ctypes.Structure):
    _fields_ = [('name', ctypes.c_wchar*128), ('vendor', wintypes.UINT), ('device', wintypes.UINT),
                ('subsys', wintypes.UINT), ('revision', wintypes.UINT), ('dedicated', ctypes.c_size_t),
                ('dedicated_system', ctypes.c_size_t), ('shared', ctypes.c_size_t),
                ('luid', ctypes.c_uint64), ('flags', wintypes.UINT)]


class GUID(ctypes.Structure):
    _fields_ = [('a', wintypes.DWORD), ('b', wintypes.WORD), ('c', wintypes.WORD), ('d', ctypes.c_ubyte*8)]


IID_FACTORY1 = GUID(0x770aae78, 0xf26f, 0x4dba, (ctypes.c_ubyte*8)(0xa8, 0x29, 0x25, 0x3c, 0x83, 0xd1, 0xb3, 0x87))


def method(obj, index, *types):
    # Call COM vtable entry `index` of interface pointer `obj`.
    vtable = ctypes.cast(ctypes.cast(obj, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))
    return ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *types)(vtable[index])


def gpus():
    """Hardware adapters in DXGI order. DirectML's default device is the first one."""
    factory = ctypes.c_void_p()
    if ctypes.windll.dxgi.CreateDXGIFactory1(ctypes.byref(IID_FACTORY1), ctypes.byref(factory)):
        return []
    found = []
    try:
        for i in range(16):
            adapter = ctypes.c_void_p()
            # IDXGIFactory1::EnumAdapters1 is vtable slot 12; IDXGIAdapter1::GetDesc1 is 10; Release is 2.
            if method(factory, 12, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p))(factory, i, ctypes.byref(adapter)):
                break
            desc = AdapterDesc()
            method(adapter, 10, ctypes.POINTER(AdapterDesc))(adapter, ctypes.byref(desc))
            method(adapter, 2)(adapter)
            if not desc.flags & 2:  # skip the Microsoft Basic Render software adapter
                found.append({'name': desc.name, 'vram': round(desc.dedicated/GB, 1)})
    finally:
        method(factory, 2)(factory)
    return found


def hardware():
    status = MemoryStatus(length=ctypes.sizeof(MemoryStatus))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
    try:
        found = gpus()
    except OSError:
        found = []
    return {'ram': round(status.total/GB, 1), 'ramFree': round(status.available/GB, 1),
            'gpu': found[0] if found else None}


if __name__ == '__main__':
    print(hardware())
