import * as T from 'three'

// Depth-aware occlusion and a small finite aperture for the presentation camera.
// Clamp focus falloff to keep the complete subject crisp during head movement.
export function optics(renderer:T.WebGLRenderer,cam:T.PerspectiveCamera,w:number,h:number){
  const buffer=new T.WebGLRenderTarget(w,h,{
    type:T.HalfFloatType,samples:4,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)
  })
  const display=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const effect=new T.ShaderMaterial({
    uniforms:{
      image:{value:buffer.texture},depth:{value:buffer.depthTexture},focal:{value:.4},
      resolution:{value:new T.Vector2(w,h)},clip:{value:new T.Vector2(cam.near,cam.far)},
      tangent:{value:Math.tan(T.MathUtils.degToRad(cam.fov/2))}
    },
    vertexShader:`
      varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      uniform sampler2D image,depth;
      uniform float focal,tangent;
      uniform vec2 resolution,clip;
      varying vec2 vUv;
      float distanceAt(vec2 coord) {
        return clip.x*clip.y/(clip.y-texture2D(depth,coord).x*(clip.y-clip.x));
      }
      vec3 view(vec2 coord){
        return vec3((coord*2.-1.)*resolution/resolution.y*tangent,-1.)*distanceAt(coord);
      }
      void main(){
        vec3 P=view(vUv);
        vec3 N=normalize(cross(dFdx(P),dFdy(P)));
        vec3 rgb=texture2D(image,vUv).rgb;
        float total=1., occlusion=0.;
        float angle=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec2 dir=vec2(cos(angle),sin(angle));
        mat2 rot=mat2(-.73737,.67549,-.67549,-.73737);
        float blur=clamp((abs(1./focal+1./P.z)-1.7)*.0027,0.,.0085);
        for(int i=0;i<28;i++){
          float u=(float(i)+.5)/28.;
          dir=rot*dir;
          if(P.z>-2.){
            float radius=(.00048+.019*u*u)/(-P.z*2.*tangent);
            vec3 delta=view(vUv+dir*radius*resolution.y/resolution)-P;
            float d=max(length(delta),.00001);
            occlusion+=max(0.,dot(N,delta)/d-.105)*(1.-smoothstep(.002,.027,d))*smoothstep(.000045,.00025,d);
          }
          if(blur>.0002){
            vec2 sampleUv=vUv+dir*sqrt(u)*blur*resolution.y/resolution;
            float weight=smoothstep(-.075,-.01,distanceAt(sampleUv)+P.z);
            total+=weight;
            rgb+=weight*texture2D(image,sampleUv).rgb;
          }
        }
        rgb/=total;
        rgb*=exp(-vec3(3.25,3.88,4.65)*occlusion/28.);
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),effect)
  quad.frustumCulled=false
  display.add(quad)
  return (scene:T.Scene,focus:number)=>{
    effect.uniforms.focal.value=focus
    renderer.setRenderTarget(buffer)
    renderer.render(scene,cam)
    renderer.setRenderTarget(null)
    renderer.render(display,ortho)
  }
}
