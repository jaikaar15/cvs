import Foundation
import Metal

struct TraceError: Error, CustomStringConvertible { let description: String; init(_ message: String) { description = message } }

final class Tracer {
    let device: MTLDevice
    let queue: MTLCommandQueue
    let pipeline: MTLComputePipelineState
    let output: MTLBuffer
    init() throws {
        guard let d = MTLCreateSystemDefaultDevice(), d.supportsRaytracing, d.supportsFamily(.apple9),
              let q = d.makeCommandQueue(), let o = d.makeBuffer(length: 384*288, options: .storageModeShared)
        else { throw TraceError("Hardware ray tracing requires a supported Apple GPU.") }
        device = d; queue = q; output = o
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        let library = try d.makeLibrary(source: String(contentsOf: url, encoding: .utf8), options: nil)
        guard let function = library.makeFunction(name: "fieldLight") else { throw TraceError("Missing Metal kernel.") }
        pipeline = try d.makeComputePipelineState(function: function)
    }
    func trace(_ vertices: Data, size: SIMD2<Float>) throws -> Data {
        guard !vertices.isEmpty, vertices.count % 36 == 0, vertices.count <= 16*1024*1024,
              let vertex = vertices.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: $0.count, options: .storageModeShared) }),
              let command = queue.makeCommandBuffer() else { throw TraceError("Invalid ray scene.") }
        let triangles = MTLAccelerationStructureTriangleGeometryDescriptor()
        triangles.vertexBuffer = vertex; triangles.vertexStride = 12
        triangles.triangleCount = vertices.count / 36; triangles.opaque = true
        let descriptor = MTLPrimitiveAccelerationStructureDescriptor()
        descriptor.geometryDescriptors = [triangles]
        let sizes = device.accelerationStructureSizes(descriptor: descriptor)
        guard let accel = device.makeAccelerationStructure(size: sizes.accelerationStructureSize),
              let scratch = device.makeBuffer(length: max(sizes.buildScratchBufferSize, 1), options: .storageModePrivate),
              let build = command.makeAccelerationStructureCommandEncoder() else { throw TraceError("Could not allocate ray scene.") }
        build.build(accelerationStructure: accel, descriptor: descriptor, scratchBuffer: scratch, scratchBufferOffset: 0)
        build.endEncoding()
        guard let compute = command.makeComputeCommandEncoder() else { throw TraceError("Could not encode field lighting.") }
        compute.setComputePipelineState(pipeline)
        compute.setAccelerationStructure(accel, bufferIndex: 0)
        compute.setBuffer(output, offset: 0, index: 1)
        var fieldSize = size
        compute.setBytes(&fieldSize, length: 8, index: 2)
        compute.dispatchThreads(MTLSize(width:384,height:288,depth:1), threadsPerThreadgroup:MTLSize(width:8,height:8,depth:1))
        compute.endEncoding()
        command.commit(); command.waitUntilCompleted()
        if let error = command.error { throw error }
        return Data(bytes: output.contents(), count: 384*288)
    }
}
func reply(_ value: String) { print(value); fflush(stdout) }
do {
    let tracer = try Tracer()
    reply("READY " + tracer.device.name)
    var fixed = Data()
    while let line = readLine() {
        autoreleasepool {
            do {
                let parts = line.split(separator: " ", omittingEmptySubsequences: false)
                guard parts.count == 4, let x = Float(parts[0]), let y = Float(parts[1]), x > 0, y > 0,
                      let dynamic = Data(base64Encoded: String(parts[3])) else { throw TraceError("Invalid frame.") }
                if !parts[2].isEmpty {
                    guard let scene = Data(base64Encoded: String(parts[2])) else { throw TraceError("Invalid geometry.") }
                    fixed = scene
                }
                var scene = fixed; scene.append(dynamic)
                reply(try tracer.trace(scene, size: SIMD2(x,y)).base64EncodedString())
            } catch { reply("ERROR " + String(describing:error)) }
        }
    }
} catch { reply("ERROR " + String(describing:error)); exit(1) }
