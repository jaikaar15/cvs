import Foundation
import IOKit
import IOKit.serial
import Darwin

/// Only open the communications port of a USB VEX IQ controller.
final class IQController {
    private var fd: Int32 = -1
    private var buffer = [UInt8]()
    private var lastRequest: TimeInterval = 0
    private var path = ""
    private var status = ""
    private func property(_ service: io_registry_entry_t, _ key: String) -> Any? {
        IORegistryEntrySearchCFProperty(service, kIOServicePlane, key as CFString, nil,
            IOOptionBits(kIORegistryIterateRecursively | kIORegistryIterateParents))
    }
    func connect() -> String {
        closePort()
        var iterator: io_iterator_t = 0
        guard IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching(kIOSerialBSDServiceValue), &iterator) == KERN_SUCCESS else { return "USB discovery failed." }
        defer { IOObjectRelease(iterator) }
        var ports = [String]()
        while true {
            let device = IOIteratorNext(iterator)
            if device == 0 { break }
            defer { IOObjectRelease(device) }
            guard (property(device, "idVendor") as? NSNumber)?.intValue == 0x2888,
                  let name = property(device, "USB Product Name") as? String,
                  name.localizedCaseInsensitiveContains("IQ"), name.localizedCaseInsensitiveContains("Controller"),
                  let port = property(device, kIOCalloutDeviceKey) as? String else { continue }
            ports.append(port)
        }
        guard let port = ports.sorted(by: { $0.localizedStandardCompare($1) == .orderedAscending }).first else {
            return "No VEX IQ USB controller detected. Power it on and connect a USB data cable."
        }
        fd = Darwin.open(port, O_RDWR | O_NOCTTY | O_NONBLOCK)
        guard fd >= 0 else { return "Cannot open \(port): \(String(cString: strerror(errno)))" }
        var tty = termios()
        guard tcgetattr(fd, &tty) == 0 else { closePort(); return "Unable to read serial settings." }
        cfmakeraw(&tty)
        cfsetspeed(&tty, speed_t(B115200))
        tty.c_cflag |= tcflag_t(CLOCAL | CREAD)
        guard tcsetattr(fd, TCSANOW, &tty) == 0 else { closePort(); return "Unable to configure the controller port." }
        path = port
        status = "Waiting for a joystick status reply."
        return ""
    }
    func closePort() {
        if fd >= 0 { Darwin.close(fd) }
        fd = -1; buffer.removeAll(); path = ""; lastRequest = 0
    }
    func poll() -> [String: Any] {
        guard fd >= 0 else { return ["error":"Controller disconnected."] }
        let now = ProcessInfo.processInfo.systemUptime
        if now - lastRequest >= 0.025 {
            // CDC2 CON_GET_STATUS_PKT. This is the only command the app sends.
            let query: [UInt8] = [0xc9,0x36,0xb8,0x47,0x58,0x3a,0,0xf1,0x27]
            let n = query.withUnsafeBytes { Darwin.write(fd, $0.baseAddress, $0.count) }
            if n < 0 && errno != EAGAIN { closePort(); return ["error":"USB controller disconnected."] }
            lastRequest = now
        }
        var bytes = [UInt8](repeating:0,count:1024)
        let count = bytes.withUnsafeMutableBytes { Darwin.read(fd, $0.baseAddress, $0.count) }
        if count < 0 && errno != EAGAIN { closePort(); return ["error":"USB read failed. Reconnect the controller."] }
        if count > 0 { buffer.append(contentsOf: bytes.prefix(count)) }
        var result: [String:Any] = ["port":path]
        while buffer.count >= 5 {
            guard buffer.starts(with:[0xaa,0x55,0x58]) else { buffer.removeFirst(); continue }
            let extra = buffer[3] & 128 != 0
            let header = extra ? 5 : 4
            let size = extra ? Int(buffer[3] & 127)*256+Int(buffer[4]) : Int(buffer[3])
            guard size >= 4 && size <= 512 else { buffer.removeFirst(); continue }
            guard buffer.count >= header+size else { break }
            let frame = Array(buffer.prefix(header+size))
            buffer.removeFirst(frame.count)
            var crc: UInt16 = 0
            for byte in frame {
                crc ^= UInt16(byte) << 8
                for _ in 0..<8 { crc = crc & 0x8000 == 0 ? crc << 1 : (crc << 1) ^ 0x1021 }
            }
            guard crc == 0, frame[header] == 0x3a else { continue }
            guard frame[header+1] == 0x76, size > 4 else { status = "Controller declined the joystick status request."; continue }
            result["sample"] = Array(frame[(header+2)..<(frame.count-2)]).map(Int.init)
            status = "Receiving controller reports."
        }
        result["status"] = status
        return result
    }
}
