#include <metal_stdlib>
#include <metal_raytracing>
using namespace metal;
using namespace raytracing;

// A world-space visibility map. Texels line up with the field plane in Three.js.
// Four samples across an overhead luminaire give moving objects a penumbra.
kernel void fieldLight(primitive_acceleration_structure scene [[buffer(0)]],
                       device uchar *visibility [[buffer(1)]],
                       constant float2 &size [[buffer(2)]],
                       uint2 pixel [[thread_position_in_grid]]) {
    constexpr uint width = 384, height = 288;
    if (pixel.x >= width || pixel.y >= height) return;
    float2 xy = ((float2(pixel) + .5f) / float2(width,height) - .5f) * size;
    ray r;
    r.origin = float3(xy, .0015f);
    r.min_distance = .001f;
    intersector<triangle_data> tracer;
    tracer.accept_any_intersection(true);
    tracer.assume_geometry_type(geometry_type::triangle);
    float light = 1.f;
    const float2 samples[] = {float2(-.35,-.14),float2(.35,-.14),float2(-.35,.14),float2(.35,.14)};
    for (uint i=0;i<4;++i) {
        float3 delta = float3(float2(-2,-1.9)+samples[i],4.08) - r.origin;
        r.direction = normalize(delta);
        r.max_distance = length(delta);
        if (tracer.intersect(r,scene).type != intersection_type::none) light -= .095f;
    }
    // Short hemisphere rays measure local occlusion separately from the long
    // luminaire rays, especially at wheel contacts and the foot of the goals.
    for (uint j=0;j<8;++j) {
        float angle = (float(j)+.5f)*.78539816f;
        float elevation = (j%2 == 0) ? .34f : .69f;
        r.direction = normalize(float3(cos(angle),sin(angle),elevation));
        r.max_distance = .095f;
        if (tracer.intersect(r,scene).type != intersection_type::none) light -= .024f;
    }
    visibility[pixel.y*width+pixel.x] = uchar(round(light*255.f));
}
