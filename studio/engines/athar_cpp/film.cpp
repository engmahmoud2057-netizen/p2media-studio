// P2Media OMEGA 12 • Athar Generalized Multi-Aspect C++17 Software Cinema Renderer
// Supports both 9:16 Shorts (1080x1920) and 16:9 Long-Form Documentaries (1920x1080)
// with 2.5D triangulated depth-mesh parallax, procedural 3D relief cartography + dynamic waypoints,
// rotating 2,770-star celestial dome, volumetric god-rays, sea caustics, golden dust,
// dynamic Yara palette override, and metallic specular-sweep Arabic typography ($0.00, 0s GPU).
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <fstream>
#include <sstream>
#include <string>
#include <algorithm>
#include <cstdint>
#include <stdexcept>
#include <iostream>
#include <thread>
using namespace std;
using U=unsigned char;
const float PI=3.141592654f;
inline float sat(float a){return min(1.f,max(0.f,a));}
inline float ss(float a,float b,float x){float v=sat((x-a)/(b-a));return v*v*(3-2*v);}
inline float sq(float x){return x*x;}
inline float fract(float x){return x-floorf(x);}
inline float mixf(float a,float b,float t){return a+(b-a)*t;}
struct C{
 float r,g,b;
 C operator+(C d)const{return {r+d.r,g+d.g,b+d.b};}
 C operator-(C d)const{return {r-d.r,g-d.g,b-d.b};}
 C operator*(float a)const{return {r*a,g*a,b*a};}
 C operator*(C d)const{return {r*d.r,g*d.g,b*d.b};}
};
inline C mixc(C a,C b,float t){return a+(b-a)*t;}
struct P{
 float x,y;
 P operator+(P d)const{return {x+d.x,y+d.y};}
 P operator-(P d)const{return {x-d.x,y-d.y};}
 P operator*(float a)const{return {x*a,y*a};}
};
inline float dot(P a,P b){return a.x*b.x+a.y*b.y;}
inline float cross(P a,P b){return a.x*b.y-a.y*b.x;}
inline P dir(float a){return {sinf(a),-cosf(a)};}
inline float len(P v){return sqrtf(dot(v,v));}
inline uint32_t hash32(uint32_t i){i=(i^(i>>16))*0x7feb352du;i=(i^(i>>15))*0x846ca68bu;return i^(i>>16);}
inline float rnd(uint32_t i){return float(hash32(i)&0xffffffu)/16777216.f;}
float noise(float x,float y){
 int i=int(floorf(x)),j=int(floorf(y));float u=ss(0,1,x-i),v=ss(0,1,y-j);
 uint32_t a=uint32_t(i)+43567u*uint32_t(j);
 return mixf(mixf(rnd(a),rnd(a+1),u),mixf(rnd(a+43567),rnd(a+43568),u),v);
}
struct RGB{U r,g,b; operator C()const{return {float(r),float(g),float(b)};}};
struct RGBA{U r,g,b,a;};
inline U asU8(float x){return U(min(255.f,max(0.f,x+.5f)));}
inline RGB rgb(C c){return {asU8(c.r),asU8(c.g),asU8(c.b)};}

int W=1080,H=1920;
float DW=1080.f,DH=1920.f,S=1.f,CX=540.f,CY=960.f;
bool IS_LANDSCAPE=false;
thread_local vector<C> screen;
C gold{255,191,92},cream{255,242,198},amber{250,133,36},sea{99,211,202},crimson{235,76,62},bgDark{4,10,16};

C parseEnvRgb(const char* name, C fallback){
 const char* raw=getenv(name);
 if(!raw||!*raw)return fallback;
 int r=-1,g=-1,b=-1;
 if(sscanf(raw,"%d,%d,%d",&r,&g,&b)==3 && r>=0 && r<=255 && g>=0 && g<=255 && b>=0 && b<=255){
  return {float(r),float(g),float(b)};
 }
 return fallback;
}
int parseEnvInt(const char* name, int fallback, int lo, int hi){
 const char* raw=getenv(name);
 if(!raw||!*raw)return fallback;
 char* end=nullptr;
 long v=strtol(raw,&end,10);
 if(end==raw)return fallback;
 return max(lo,min(hi,int(v)));
}
float parseEnvFloat(const char* name, float fallback, float lo, float hi){
 const char* raw=getenv(name);
 if(!raw||!*raw)return fallback;
 char* end=nullptr;
 float v=strtof(raw,&end);
 if(end==raw||!isfinite(v))return fallback;
 return max(lo,min(hi,v));
}

struct Sprite{
 int w=0,h=0;vector<RGBA> pix;
 void load(const string& path){
  ifstream f(path,ios::binary);
  if(!f){w=0;h=0;pix.clear();return;}
  f.read((char*)&w,4);f.read((char*)&h,4);
  if(w<=0||h<=0||w>8192||h>8192){w=0;h=0;pix.clear();return;}
  pix.resize(size_t(w)*size_t(h));
  f.read((char*)pix.data(),pix.size()*4);
 }
 void draw(float x,float y,float alpha=1,float scale=1,bool shine=false,float t=0)const{
  if(w<=1||h<=1||alpha<.001f)return;
  float k=S*scale,xx=x*S-w*k*.5f,yy=y*S-h*k*.5f;
  for(int j=max(0,int(ceilf(yy)));j<min(H,int(yy+k*(h-1)));j++){
   float b=(j-yy)/k;int v=min(h-2,max(0,int(b)));float f=b-v;
   for(int i=max(0,int(ceilf(xx)));i<min(W,int(xx+k*(w-1)));i++){
    float a=(i-xx)/k;int u=min(w-2,max(0,int(a)));float g=a-u;
    auto p=&pix[v*w+u];if(!(p->a|p[1].a|p[w].a|p[w+1].a))continue;
    float a0=alpha*(1-f)*(1-g)*p->a/255.f,a1=alpha*(1-f)*g*p[1].a/255.f,a2=alpha*f*(1-g)*p[w].a/255.f,a3=alpha*f*g*p[w+1].a/255.f;
    auto col=[](RGBA c){return C{float(c.r),float(c.g),float(c.b)};};
    C l=col(*p)*a0+col(p[1])*a1+col(p[w])*a2+col(p[w+1])*a3;
    if(shine){float z=sat(1-abs(a/w+b/h*.11f-(1.5f-t*1.82f))*5.f);l=l+C{40,65,80}*(z*z*sat(l.r/220.f));}
    C &c=screen[j*W+i];c=c*(1-a0-a1-a2-a3)+l;
   }
  }
 }
};

struct Texture{
 int w=0,h=0;vector<RGB> px;
 void load(const string& path,int a,int b){
  w=a;h=b;px.resize(size_t(w)*size_t(h));
  ifstream f(path,ios::binary);
  if(!f.read((char*)px.data(),size_t(w)*size_t(h)*3))throw runtime_error("Missing plate "+path);
 }
 inline C get(float x,float y)const{
  x=min(w-1.01f,max(0.f,x));y=min(h-1.01f,max(0.f,y));int i=int(x),j=int(y);float u=x-i,v=y-j;
  const RGB *p=&px[j*w+i];return mixc(mixc(C(p[0]),C(p[1]),u),mixc(C(p[w]),C(p[w+1]),u),v);
 }
} plate;

void light(P m,float rx,float ry,C col,float power=1){
 m=m*S;rx=max(.7f,rx*S);ry=max(.7f,ry*S);float dx=1/rx,dy=1/ry;
 for(int y=max(0,int(m.y-ry));y<=min(H-1,int(m.y+ry));y++){
  float f=1-sq((y-m.y)*dy);
  for(int x=max(0,int(m.x-rx));x<=min(W-1,int(m.x+rx));x++){
   float z=max(0.f,f-sq((x-m.x)*dx));C &a=screen[y*W+x];a=a+col*(z*z*z*power);
  }
 }
}
void flare(P m,float f,C col=gold){
 light(m,121,121,amber,f*.32f);light(m,230,4,cream,f*.33f);light(m,7,85,col,.31f*f);
 light(m,49,49,col,.71f*f);light(m,20,20,cream,1.45f*f);
}
void line(P a,P b,float width,C color,float alpha=1){
 if(alpha<=0)return;
 a=a*S;b=b*S;width*=S;P d=b-a;float il=1/max(1e-6f,dot(d,d));float rad=width*.5f+1;
 for(int y=max(0,int(min(a.y,b.y)-rad));y<=min(H-1,int(max(a.y,b.y)+rad));y++){
  for(int x=max(0,int(min(a.x,b.x)-rad));x<=min(W-1,int(max(a.x,b.x)+rad));x++){
   P v=P{float(x),float(y)}-a;float h=sat(dot(v,d)*il);float w=sat((.5f*width+.5f)-len(v-d*h));
   if(w>0){C &c=screen[y*W+x];c=mixc(c,color,w*alpha);}
  }
 }
}
void ring(P o,float r,float w,C col,float alpha=1,float start=0,float ang=PI*2){
 int n=max(18,int(r*abs(ang)*.29f));P old=o+dir(start)*r;
 for(int i=1;i<=n;i++){P p=o+dir(start+ang*i/n)*r;line(old,p,w,col,alpha);old=p;}
}
void jewel(P at,float rad,float t,float a,C col=gold){
 for(int k=0;k<4;k++)line(at+dir(PI*.5f*k)*rad,at+dir(PI*.5f*(k+1))*rad,2.3f,cream,a);
 float f=fract(t*.57f);
 ring(at,rad*1.4f,1.6f,col,.96f*a);ring(at,rad*(1.4f+2.3f*f),2.f,col,(1-f)*a);
 light(at,rad*3.4f,rad*3.4f,col,.56f*a);light(at,rad*1.06f,rad*1.06f,cream,2*a);
}
void ornament(P m,float size,float angle,float a){
 for(int k=0;k<8;k++){
  P v=dir(angle+PI*k/4),u=dir(angle+PI*(k+.5f)/4);
  line(m+v*size,m+u*(size*.55f),2,gold,a);
  line(m+u*(size*.55f),m+dir(angle+PI*(k+1)/4)*size,2,gold,a);
  line(m+v*(size*.80f),m+dir(angle+PI*(k+2)/4)*(size*.80f),1.15f,cream,.7f*a);
 }
 light(m,size*.44f,size*.44f,gold,1.4f*a);
}
// Omni V3 Procedural Symbols: 0=star, 1=crescent, 2=shield, 3=drop
void draw_symbol(int shape, P m, float sz, float a){
 if(shape==0){
  ring(m,sz*.92f,1.5f,cream,.54f); ornament(m,sz,0,a);
 }else if(shape==1){
  float R=sz*1.85f;
  for(int y=max(0,int((m.y-R*1.3f)*S));y<=min(H-1,int((m.y+R*1.3f)*S));y++){
   for(int x=max(0,int((m.x-R*1.3f)*S));x<=min(W-1,int((m.x+R*1.3f)*S));x++){
    P q{x/S-m.x, y/S-m.y};
    float d1=len(q)-R, d2=len(q-P{R*.42f,-R*.18f})-R*.84f;
    float edge=sat(.5f-d1)*sat(d2+.5f);
    if(edge>0){C &c=screen[y*W+x]; c=mixc(c,cream,edge*a);}
   }
  }
  light(m-P{R*.2f,0},R*2.4f,R*2.4f,gold,.55f*a);
  light(m-P{R*.2f,0},R*1.0f,R*1.0f,cream,.75f*a);
 }else if(shape==2){
  P pts[6]={{m.x,m.y-sz*1.45f},{m.x+sz*1.05f,m.y-sz*.85f},{m.x+sz*.90f,m.y+sz*.45f},{m.x,m.y+sz*1.55f},{m.x-sz*.90f,m.y+sz*.45f},{m.x-sz*1.05f,m.y-sz*.85f}};
  for(int k=0;k<6;k++){
   line(pts[k],pts[(k+1)%6],3.2f,gold,a);
   line(m+(pts[k]-m)*.65f,m+(pts[(k+1)%6]-m)*.65f,1.6f,cream,.75f*a);
  }
  ornament(m,sz*.48f,0,a);
  light(m,sz*1.8f,sz*1.8f,amber,.45f*a);
 }else{
  ring(m+P{0,sz*.3f},sz*.65f,2.2f,sea,a,PI*.2f,PI*1.6f);
  line(m+P{0,-sz*1.2f},m+P{sz*.58f,sz*.15f},2.2f,cream,a);
  line(m+P{0,-sz*1.2f},m+P{-sz*.58f,sz*.15f},2.2f,cream,a);
  light(m,sz*1.6f,sz*1.6f,sea,.65f*a);
 }
}

// Procedural 3D Shaded Relief Cartography (schematic topography, dynamic waypoint sprites)
const int TW=1728,TH=2336;
struct Land{float z;RGB c;U sea;};
vector<Land> land;
float coast(float y){return -.39f+.23f*y+.064f*sinf(6*y)+.044f*sinf(11*y+1.4f)+.019f*sinf(25*y);}
void atlas(const string& path){
 land.resize(TW*TH);ifstream f(path,ios::binary);
 if(f&&f.read((char*)land.data(),land.size()*sizeof(Land)))return;
 vector<float> rock(TW*TH);
 for(int j=0;j<TH;j++)for(int i=0;i<TW;i++){
  float x=(i-TW/2)/920.f,y=(j-TH/2)/920.f;int idx=j*TW+i;
  float a=noise(6*x+142,5*y),b=noise(6*y-10,6*x);
  float p=(x-.18f*y+.093f*a+.015f*b)*8.3f,q=(y+.3f*x+.07f*b)*6.2f;
  float ridge=0,h=.5f,weight=1;
  for(int k=0;k<8;k++){
   float n=noise(p,q);float r=1-abs(2*n-1);r=r*r;
   ridge+=h*r*weight;weight=sat(1.75f*r+.13f);
   float xx=1.74f*p+1.04f*q+44;q=-1.04f*p+1.74f*q+8;p=xx;h*=.52f;
  }
  float d=x-coast(y)+.06f*(noise(18*x,25*y)-.5f)+.014f*(noise(110*x,80*y)-.5f)+ridge*.022f;
  float base=ss(0,.18f,d)*(.48f+.55f*noise(3*x-10,3*y+12));
  float z=base*(.011f+.115f*ridge+.025f*a)+.0009f*rnd(idx);
  auto &L=land[idx];L.z=d>0?z:0; L.sea=d<0;rock[idx]=d;
 }
 for(int j=0;j<TH;j++)for(int i=0;i<TW;i++){
  int id=j*TW+i;auto &L=land[id];float d=rock[id];float grit=rnd(id*17u);
  C col;
  if(L.sea){
   float ca=expf(d*16);col=mixc(C{4,23,34},C{24,94,102},ca)+C{4,7,10}*(grit-.5f);
   col=col+sea*(.19f*expf(d*420)+.09f*ca*ss(.8f,1.f,sinf(d*420)));
  }else{
   float dx=460*(land[min(i+1,TW-1)+j*TW].z-land[max(0,i-1)+j*TW].z);
   float dy=460*(land[i+min(j+1,TH-1)*TW].z-land[i+max(j-1,0)*TW].z);
   float illum=sat((.76f*dx+.52f*dy+.31f)/sqrtf(1+dx*dx+dy*dy));
   float shadow=1;
   for(int k=2;k<135&&k<i&&k*.69f<j;k+=max(1,k/4)){
    float diff=(land[id-k-int(k*.69f)*TW].z-L.z)*920/k;
    shadow=min(shadow,.14f+.86f*ss(.88f,.24f,diff));
   }
   float shelf=expf(-d*18);float z=L.z;
   C base=C{12,29,34}+C{13,10,7}*(grit-.5f)+C{50,32,13}*shelf;
   float topo=ss(.96f,1.f,sinf(z*630.f));
   col=base+C{174,129,74}*(illum*shadow*(.56f+z*5+grit*.09f))+C{34,26,10}*topo;
   col=col+C{170,127,53}*(.79f*expf(-d*440));
  }
  L.c=rgb(col);
 }
 ofstream out(path,ios::binary);out.write((char*)land.data(),land.size()*sizeof(Land));
}

struct Cam{
 float zoom,cx,cy,tilt;
 P project(float x,float y,float z=0)const{
   float v=(y-cy)*zoom,k=1/(1-v*.24f);
   float span=IS_LANDSCAPE?1380.f:1080.f;
   float horizon=IS_LANDSCAPE?(DH*.44f):807.f;
   return {CX+(x-cx)*zoom*span*k,horizon+(v*tilt-z*zoom*.46f)*1080.f*k};
 }
};

void ground(Cam cam){
 fill(screen.begin(),screen.end(),C{6,17,22});
 vector<int> last(W,-1);vector<C> prev(W,C{10,21,27});
 float horizon=IS_LANDSCAPE?(DH*.44f):807.f;
 float spanFactor=IS_LANDSCAPE?(920.f*(DW/1380.f)*0.5f):460.f;
 int j0=max(0,int(TH/2+(cam.cy-1.32f/cam.zoom)*920)),j1=min(TH,int(TH/2+(cam.cy+1.12f/cam.zoom)*920));
 for(int j=j0;j<j1;j++){
  float v=((j-TH/2)/920.f-cam.cy)*cam.zoom,k=1/(1-v*.24f);
  float y0=(horizon+v*cam.tilt*1080.f*k)*S,zk=cam.zoom*496.8f*k*S;
  float x0=TW/2+cam.cx*920-spanFactor/(cam.zoom*k),xx=(spanFactor*2.f)/(W*cam.zoom*k);
  if(y0>H+zk*.18f)break;
  for(int i=0;i<W;i++){
   float fx=x0+i*xx;int ix=max(0,min(int(fx),TW-2));float f=sat(fx-ix);
   auto p=&land[j*TW+ix];float h=mixf(p[0].z,p[1].z,f);int y=min(H-1,int(y0-h*zk));
   C c=mixc(C(p[0].c),C(p[1].c),f);
   if(y>last[i]){float r=1.f/(y-last[i]);for(int l=last[i]+1;l<=y;l++)screen[l*W+i]=mixc(prev[i],c,(l-last[i])*r);}
   last[i]=max(-1,y);prev[i]=c;
  }
 }
 for(int i=0;i<W;i++)for(int y=last[i]+1;y<H;y++)screen[y*W+i]=prev[i];
 for(int i=-14;i<=14;i++){
  line(cam.project(.14f*i,cam.cy-.97f/cam.zoom),cam.project(.14f*i,cam.cy+.99f/cam.zoom),1,cream,.085f);
  line(cam.project(-1.3f,i*.14f),cam.project(1.3f,i*.14f),1,cream,.075f);
 }
}

Sprite wp0,wp1,wp2,northSp,southSp;
P mkk{.115f,.238f},mdn{-.038f,-.405f},gth{.122f,.426f};
P bez(P a,P b,P c,P d,float t){float s=1-t;return a*(s*s*s)+b*(3*t*s*s)+c*(3*t*t*s)+d*(t*t*t);}
void nav(int mode,float u,float t){
 float e=ss(.00f,.96f,u),down=mode==1?ss(.0f,.32f,u):0;
 float zBase=IS_LANDSCAPE?0.88f:1.08f;
 Cam cam{zBase+.14f*e,0.f+.018f*e,-.026f+.02f*e,.82f};
 if(mode==1){cam={zBase+.14f+.36f*down+.18f*u,.018f+.078f*down,.274f*down+.015f*u,.82f+.08f*down};}
 if(mode==2){cam={zBase+.28f-.19f*e,.088f-.073f*e,.048f-.075f*u,.76f+.12f*e};}
 if(mode==3){cam={zBase-.06f+.10f*e,.02f-.088f*e,.10f-.12f*e,.83f};}
 ground(cam);
 auto pt=[&](P a){return cam.project(a.x,a.y,.042f);};
 P m=pt(mkk),n=pt(mdn),s=pt(gth);
 float topFadeMin=IS_LANDSCAPE?90.f:265.f, topFadeMax=IS_LANDSCAPE?150.f:325.f;
 auto route=[&](int id,float stop,bool dotted,float intensity){
   auto coord=[&](float v){
    if(id==0)return pt(bez(mkk,{.058f,.07f},{.03f,-.21f},mdn,v));
    if(id==1)return pt(bez(mkk,{.14f,.29f},{.093f,.342f},gth,v));
    if(v<.38f)return pt(bez(gth,{.075f,.56f},{-.16f,.395f},{-.197f,.18f},v/.38f));
    return pt(bez({-.197f,.18f},{-.244f,.018f},{-.362f,-.325f},mdn,(v-.38f)/.62f));};
   P a=coord(0);float l=0;
   for(int k=1;k<=240;k++){
    float v=min(stop,k/240.f);P b=coord(v);l+=len(b-a);
    if(!dotted||fmodf(l,28.f)<15){
      float vis=ss(topFadeMin,topFadeMax,b.y);
      line(a,b,12,amber,.18f*intensity*vis);line(a,b,dotted?3.7f:5.5f,dotted?cream:gold,intensity*vis);
      if(!dotted)line(a,b,1.65f,cream,intensity*vis);
    }
    a=b;if(v>=stop)break;
   }
   flare(a,(.98f-.62f*ss(.96f,1.f,stop))*intensity*ss(topFadeMin,topFadeMax,a.y));
 };
 if(mode==0)route(0,.09f+.91f*ss(-.05f,.74f,u),true,1);
 if(mode==1){route(0,1,true,1-.86f*down);route(1,ss(.18f,.73f,u),false,1);}
 if(mode==2)route(0,ss(.025f,.75f,u),true,1);
 if(mode==3){route(1,1,false,.75f);route(2,.03f+.97f*ss(0.f,.95f,u),false,1);}
 jewel(m,18,t,1);jewel(n,18,t+.4f,ss(topFadeMin+10,topFadeMax+10,n.y));
 if(wp0.w>4)wp0.draw(m.x+115,m.y-9,1);
 if(wp1.w>4)wp1.draw(n.x+145,n.y-7,ss(topFadeMin+14,topFadeMax+20,n.y));
 if((mode==1||mode==3) && wp2.w>4){
  float a=mode==1?ss(.24f,.55f,u):1;jewel(s,17,t+.2f,a);wp2.draw(s.x-145,s.y+10,a);
 }
 P o={IS_LANDSCAPE?210.f:220.f, IS_LANDSCAPE?340.f:731.f};float rad=IS_LANDSCAPE?94.f:116.f;
 float turn=mode==1?ss(.06f,.47f,u):0;
 float spin=mode==0?(-1.3f*expf(-6*u)*cosf(u*9)):0;
 float angle=turn*PI+spin+(mode==1?.14f*sinf(PI*ss(.07f,.68f,u)):0);
 light(o,rad*1.7f,rad*1.7f,C{-12,-24,-28},.95f);
 for(int k=0;k<72;k++){
  float a=k*PI/36;P v=dir(a);
  line(o+v*(rad-(k%9==0?24:k%3==0?15:8)),o+v*rad,k%9==0?3.6f:1.6f,k%3==0?cream:gold,.84f);
 }
 ring(o,rad+7,1.4f,gold,.83f);ring(o,rad-28,1,gold,.53f);
 for(int j=0;j<4;j++){
  P a=o+dir(angle+j*PI/2)*(j%2?14.f:(rad*.75f)),b=o+dir(angle+(j+1)*PI/2)*(j%2?(rad*.75f):14.f);
  for(int k=0;k<=72;k++)line(o,a+(b-a)*(k/72.f),1.9f,j==0?cream:j==3?gold:j==1?C{127,96,53}:C{74,52,32},1);
 }
 ring(o,8,5,C{38,28,20});light(o,10,10,cream,1);
 if(turn<.99f && northSp.w>4)northSp.draw(o.x,o.y-rad-46,1-turn);
 if(turn>0 && southSp.w>4)southSp.draw(o.x,o.y+rad+46,turn);
}

// Omni V3 Scene 15 — Dual-Converging 3D Topographic Relief Map (`map_duel`, 9:16 & 16:9 responsive!)
P bez2(P a,P b,P c,float t){float s=1-t;return a*(s*s)+b*(2*s*t)+c*(t*t);}
struct DuelMap{
 P pA{-0.03f,-0.32f}, pB{0.12f,0.28f}, pMeet{-0.14f,-0.04f};
 float compassDeg=205.f, zoom0=1.04f, zoom1=1.38f;
 C colA{255,191,92}, colB{235,76,62};
 Sprite lblA, lblB, lblMeet, lblDir;
};
void nav_duel(const DuelMap& dm, float u, float t){
 float e=ss(0.f,0.95f,u);
 float zScale=IS_LANDSCAPE?0.84f:1.0f;
 P center0=(dm.pA+dm.pB)*0.5f;
 Cam cam{mixf(dm.zoom0*zScale,dm.zoom1*zScale,e), mixf(center0.x,dm.pMeet.x+0.03f,e*0.7f), mixf(center0.y,dm.pMeet.y+0.02f,e*0.7f), mixf(0.80f,0.88f,e)};
 ground(cam);
 auto pt=[&](P a){return cam.project(a.x,a.y,.042f);};
 float stop=0.04f+0.96f*ss(0.02f,0.78f,u);
 P midA=(dm.pA+dm.pMeet)*0.5f+P{-0.05f,0.03f};
 P pa=pt(dm.pA);
 for(int k=1;k<=180;k++){
  float v=min(stop,k/180.f); P cur=pt(bez2(dm.pA,midA,dm.pMeet,v));
  line(pa,cur,12,amber,.20f); line(pa,cur,5.5f,dm.colA,1.f); line(pa,cur,1.7f,cream,1.f);
  pa=cur; if(v>=stop)break;
 }
 flare(pa,0.95f,dm.colA);
 P midB=(dm.pB+dm.pMeet)*0.5f+P{-0.07f,-0.04f};
 P pb=pt(dm.pB);
 for(int k=1;k<=180;k++){
  float v=min(stop,k/180.f); P cur=pt(bez2(dm.pB,midB,dm.pMeet,v));
  line(pb,cur,12,dm.colB,.26f); line(pb,cur,5.5f,dm.colB,0.95f); line(pb,cur,1.6f,amber,1.f);
  pb=cur; if(v>=stop)break;
 }
 flare(pb,0.90f,dm.colB);
 P aPt=pt(dm.pA), bPt=pt(dm.pB), mPt=pt(dm.pMeet);
 jewel(aPt,17,t,1.f,dm.colA);
 jewel(bPt,17,t+.3f,1.f,dm.colB);
 float meetA=ss(0.55f,0.85f,u);
 jewel(mPt,21,t+.5f,meetA,dm.colA);
 if(meetA>0.1f)flare(mPt,meetA*1.3f,dm.colA);
 auto clampX=[&](float x){return max(DW*0.12f,min(DW*0.88f,x));};
 auto clampY=[&](float y){return max(DH*0.14f,min(DH*0.84f,y));};
 dm.lblA.draw(clampX(aPt.x+120), clampY(aPt.y-10), 1.f);
 dm.lblB.draw(clampX(bPt.x+110), clampY(bPt.y+10), 1.f);
 dm.lblMeet.draw(clampX(mPt.x-115), clampY(mPt.y-14), meetA);
 P o={IS_LANDSCAPE?(DW*0.13f):(DW*0.79f), IS_LANDSCAPE?(DH*0.33f):(DH*0.35f)};
 float rad=IS_LANDSCAPE?86.f:102.f;
 float angle=ss(0.05f,0.55f,u)*(dm.compassDeg*PI/180.f)-1.0f*expf(-6*u)*cosf(u*9);
 light(o,rad*1.7f,rad*1.7f,C{-12,-24,-28},.95f);
 for(int k=0;k<72;k++){
  float a=k*PI/36;P v=dir(a);
  line(o+v*(rad-(k%9==0?24:k%3==0?15:8)),o+v*rad,k%9==0?3.6f:1.6f,k%3==0?cream:gold,.84f);
 }
 ring(o,rad+7,1.4f,gold,.83f);ring(o,rad-28,1,gold,.53f);
 for(int j=0;j<4;j++){
  P a=o+dir(angle+j*PI/2)*(j%2?14.f:(rad*.75f)),b=o+dir(angle+(j+1)*PI/2)*(j%2?(rad*.75f):14.f);
  for(int k=0;k<=72;k++)line(o,a+(b-a)*(k/72.f),1.9f,j==0?cream:j==3?gold:j==1?C{127,96,53}:C{74,52,32},1);
 }
 ring(o,8,5,C{38,28,20});light(o,10,10,cream,1);
 if(dm.lblDir.w>4)dm.lblDir.draw(o.x, o.y+rad+48.f, ss(0.15f,0.45f,u));
}

// Omni V3 Scene 20 — Procedural Particle Force-Ratio Infographic (9:16 & 16:9 responsive!)
void force_ratio(float u, float t, int leftCount, int rightCount, C leftCol, C rightCol, const Sprite& lblL, const Sprite& lblR){
 for(int j=0;j<H;j++){
  float y=j/float(H);
  for(int i=0;i<W;i++){
   float x=i/float(W);
   float side=ss(0.42f,0.58f,x);
   C cL=mixc(C{24,10,14},bgDark,y);
   C cR=mixc(C{8,24,32},bgDark,y);
   screen[j*W+i]=mixc(cL,cR,side);
  }
 }
 float xPad=DW*0.07f, yTop=IS_LANDSCAPE?(DH*0.18f):(DH*0.19f), yBot=IS_LANDSCAPE?(DH*0.54f):(DH*0.54f);
 float hSpan=yBot-yTop;
 for(int k=1;k<10;k++) line({DW*(k/10.f),yTop},{DW*(k/10.f),yBot},1.f,cream,0.05f);
 for(int k=0;k<=6;k++) line({xPad,yTop+hSpan*(k/6.f)},{DW-xPad,yTop+hSpan*(k/6.f)},1.f,cream,0.05f);

 float divA=ss(0.0f,0.28f,u);
 line({CX,yTop+20.f},{CX,yBot},2.5f,rightCol,divA*0.75f);
 light({CX,(yTop+yBot)*0.5f},40,hSpan*0.5f,rightCol,divA*0.18f);

 float barW=DW-2.f*xPad, barY=yTop+26.f;
 float fracL=float(leftCount)/max(1,leftCount+rightCount);
 float fillU=ss(0.08f,0.65f,u);
 line({xPad,barY},{xPad+barW*fracL*fillU,barY},10.f,leftCol,0.92f);
 line({DW-xPad,barY},{DW-xPad-barW*(1.f-fracL)*fillU,barY},10.f,rightCol,0.96f);

 float boxTop=barY+44.f, boxH=max(80.f,yBot-boxTop-18.f);
 float leftW=max(120.f,(CX-xPad)-DW*0.04f);
 float rightX0=CX+DW*0.04f, rightW=max(120.f,(DW-xPad)-rightX0);

 int cappedL=min(1600,max(1,leftCount));
 int showL=int(cappedL*ss(0.02f,0.58f,u));
 for(int k=0;k<showL;k++){
  float rx=rnd(k*37u+11u), ry=rnd(k*73u+29u);
  float px=xPad+rx*leftW + 10.f*sinf(t*1.8f+k*.3f)*ss(0.2f,1.f,u);
  float py=boxTop+ry*boxH + 7.f*cosf(t*1.5f+k*.2f);
  float pulse=0.65f+0.35f*sinf(t*5.f+k);
  light({px,py},4.4f,4.4f,leftCol,0.55f*pulse);
  light({px,py},1.8f,1.8f,amber,0.85f*pulse);
 }

 int cappedR=min(1200,max(1,rightCount));
 int cols=IS_LANDSCAPE?22:14;
 int rows=max(1,(cappedR+cols-1)/cols);
 int showR=int(cappedR*ss(0.10f,0.68f,u));
 for(int k=0;k<showR;k++){
  int r=k/cols, c=k%cols;
  float px=rightX0 + (cols>1 ? c*(rightW/float(cols-1)) : rightW*0.5f);
  float py=boxTop + (rows>1 ? r*(boxH/float(rows-1)) : boxH*0.5f);
  float pulse=0.75f+0.25f*sinf(t*4.f+r*0.3f);
  light({px,py},6.2f,6.2f,rightCol,0.52f*pulse);
  light({px,py},2.2f,2.2f,cream,1.05f*pulse);
 }

 lblL.draw(xPad+leftW*0.5f, yTop-22.f, ss(0.08f,0.35f,u));
 lblR.draw(rightX0+rightW*0.5f, yTop-22.f, ss(0.14f,0.42f,u));
}

struct V{P q,uv;};
void tri(V a,V b,V c){
 P u=b.q-a.q,v=c.q-a.q;float det=cross(u,v);if(abs(det)<.001f)return;
 float inv=1/det;
 int x0=max(0,int(ceilf(min({a.q.x,b.q.x,c.q.x})))),x1=min(W-1,int(max({a.q.x,b.q.x,c.q.x})));
 int y0=max(0,int(ceilf(min({a.q.y,b.q.y,c.q.y})))),y1=min(H-1,int(max({a.q.y,b.q.y,c.q.y})));
 P du=b.uv-a.uv,dv=c.uv-a.uv;
 for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
  P r=P{float(x),float(y)}-a.q;float aa=cross(r,v)*inv,bb=cross(u,r)*inv;
  if(aa>=-.0001f&&bb>=-.0001f&&aa+bb<1.0001f){
   P l=a.uv+du*aa+dv*bb;
   screen[y*W+x]=plate.get(l.x,l.y);
  }
 }
}
float depth(int id,float x,float y){
 switch(id){
  case 0:return .12f+.84f*ss(.2f,.94f,y);
  case 1:return .14f+.77f*max(ss(.12f,.42f,abs(x-.32f)),ss(.55f,.99f,y));
  case 2:return .18f+.8f*ss(.15f,1.f,y);
  case 3:case 4:return .12f+.88f*ss(.18f,.39f,abs(x-.47f)*.59f+abs(y-.45f)*1.53f);
  case 5:return .1f+.8f*y*y;
  case 6:return .1f+.69f*ss(.18f,.98f,y)+.19f*ss(.5f,.15f,x);
  case 7:return .25f+.63f*ss(.20f,.67f,x+.28f*y);
  default:return .22f+.62f*y;
 }
}
void dome(float t,float gain,float ymax,float cx,float cy,float val){
 float co=cosf(t),si=sinf(t);
 float span=max(DW,DH)*1.18f;
 for(int k=1;k<2770;k++){
  float px=rnd(89*k)*span*2.f-span,py=rnd(113*k)*span*2.f-span;
  float x=cx+co*px+si*py,y=cy-si*px+co*py;
  if(y<0||y>ymax||x<0||x>=DW)continue;
  float r=rnd(k+1790);float b=r*r*r*gain*(.75f+.25f*cosf(val*3+rnd(k)*6.3f))*ss(ymax,ymax-143,y);
  if(b<.042f)continue;
  light({x,y},1.9f+2*r,1.9f+2*r,C{212,228,252},b);
  if(r>.975f){light({x,y},15,15,C{103,174,255},b*.41f);light({x,y},2,11,cream,b*.5f);}
 }
}
void night(float u,float t,int symCount=3,int symShape=0){
 float r=.56f*u,co=cosf(r),si=sinf(r);
 float aspect=DW/DH;
 for(int j=0;j<H;j++){
  float y=(j+.5f)/H;
  for(int i=0;i<W;i++){
   float x=((i+.5f)/W-.5f)*aspect,p=x*.56f*co-(y-.37f)*si,q=x*.56f*si+(y-.37f)*co;
   float a=noise(5*p+7,7*q+17),b=noise(25*p+4,23*q),c=noise(84*p,71*q+8);
   float d=sat(1-abs((q-.62f*p+.11f*(a-.5f)+.04f*b)*4.8f));
   C col=mixc(C{3,9,24},C{27,74,112},ss(-.12f,.6f,y))*(.82f+.18f*a);
   col=col+C{110,105,118}*(d*d*(.11f+.45f*a*b+.27f*c*b)*(.72f+.28f*rnd(i+W*j)));
   col=mixc(col,C{212,114,68},ss(.43f,.699f,y)*(.47f+.12f*cosf(6*PI*u)));
   screen[j*W+i]=col;
  }
 }
 dome(r,1.4f,DH*.64f,CX,DH*.37f,t);
 for(int layer=0;layer<4;layer++)for(int x=0;x<W;x++){
  float v=x/float(W)+.03f*u*(layer+1);float edge=.68f+.07f*layer;
  for(int k=0;k<8;k++)edge-=(.094f/(1<<k))*noise((v*3.3f+layer*14.27f)*(1<<k),layer*7.11f);
  C col=C{30,40,57}*(1-.23f*layer);
  for(int y=max(0,int(edge*H));y<H;y++)screen[y*W+x]=col;
 }
 int cnt=max(0,min(12,symCount));
 if(cnt<=0)return;
 int rows=(cnt<=5)?1:2;
 int topN=(rows==1)?cnt:(cnt+1)/2;
 int botN=cnt-topN;
 float sz=(cnt==1)?42.f:(cnt<=4)?28.f:(cnt<=6)?22.f:18.f;
 float stepU=0.76f/max(1,cnt);
 float baseY=IS_LANDSCAPE?(DH*.39f):815.f;
 for(int j=0;j<cnt;j++){
  int row=(j<topN)?0:1;
  int idx=(row==0)?j:(j-topN);
  int rcnt=(row==0)?topN:botN;
  float rowSpan=(rcnt<=1)?0.f:min(DW*0.68f,(rcnt-1)*(cnt<=4?190.f:132.f));
  float px=(rcnt<=1)?CX:(CX+rowSpan*0.5f-idx*(rowSpan/(rcnt-1)));
  float py=(rows==1)?baseY:(row==0?(baseY-58.f):(baseY+74.f));
  P p{px,py};
  float tS=0.04f+j*stepU;
  float a=ss(tS,tS+min(0.15f,stepU*0.7f),u);
  if(idx<rcnt-1 && symShape!=1){
   float nx=CX+rowSpan*0.5f-(idx+1)*(rowSpan/(rcnt-1));
   line({p.x-sz*1.25f,p.y},{nx+sz*1.25f,p.y},1.8f,gold,.4f*a);
  }
  draw_symbol(symShape,p,sz,a);
  flare(p,a*(1-.75f*ss(tS+stepU*0.6f,tS+stepU*1.2f,u)));
 }
}

// Omni V3 Scene 9 — Universal 2.5D Plate with 7 Camera Rigs + 8 Volumetric Shaders (9:16 & 16:9!)
// camMode: 0=push, 1=pull, 2=pan_left, 3=pan_right, 4=tilt_up, 5=tilt_down, 6=orbit
// fxMode:  0=none, 1=rays, 2=lanterns, 3=stars, 4=embers, 5=rain, 6=descent, 7=sea_caustics
void cinema_omni(float u, float t, float motion, int camMode, int fxMode, float lx, float ly){
 const int nx=90,ny=120;V prev[nx+1],row[nx+1];
 float ww=max(8.f,plate.w-4.f),hh=max(8.f,plate.h-4.f);
 float mag=max(DW/ww,DH/hh)*1.12f;
 float f=u*motion+.5f*(1-motion);
 float forward=0.45f*f, dx=0.f, dy=0.f, bias=1.12f, cy=CY;
 switch(camMode){
  case 0: forward=0.52f*f; dx=-70.f*(f-.5f); dy=-34.f*f; break;
  case 1: forward=0.48f*(1-f); dx=76.f*(f-.5f); dy=30.f*(f-.5f); break;
  case 2: forward=0.28f*f; dx=-155.f*(f-.5f); dy=-20.f*(f-.5f); bias=1.15f; break;
  case 3: forward=0.28f*f; dx=155.f*(f-.5f); dy=-20.f*(f-.5f); bias=1.15f; break;
  case 4: forward=0.32f*f; dx=40.f*(f-.5f); dy=145.f*f-80.f; cy=DH*0.58f; bias=1.15f; break;
  case 5: forward=0.34f*f; dx=-40.f*(f-.5f); dy=-140.f*f+70.f; cy=DH*0.38f; bias=1.15f; break;
  case 6: forward=0.28f+0.18f*sinf(PI*f); dx=115.f*sinf(PI*(f-.5f)); dy=-55.f*cosf(PI*f); bias=1.15f; break;
 }
 auto position=[&](float x,float y){
  float depthZ=.16f+.78f*ss(.15f,.95f,y);
  float scale=bias/(1-forward*(.26f+.46f*depthZ));
  return P{CX+((x-.5f)*ww*mag+dx*depthZ)*scale,cy+((y-.5f)*hh*mag+(CY-cy)+dy*depthZ)*scale};
 };
 for(int j=0;j<=ny;j++){
  float y=j/float(ny);
  for(int i=0;i<=nx;i++){
   float x=i/float(nx);row[i]={position(x,y)*S,{2+x*ww,2+y*hh}};
   if(j&&i){tri(prev[i-1],prev[i],row[i]);tri(prev[i-1],row[i],row[i-1]);}
  }
  copy(row,row+nx+1,prev);
 }
 if(fxMode==1){
  P a=position(lx,ly); float gain=.60f+.16f*sinf(3*u+.55f);
  float raySpan=IS_LANDSCAPE?760.f:990.f;
  int yStart=max(0,int(a.y*S)), yEnd=min(H,int((a.y+raySpan)*S));
  for(int x=0;x<W;x+=2){
   float ddx=x/S-a.x;
   for(int y=yStart;y<yEnd;y++){
    float ddy=y/S-a.y, k=ddx/(ddy+150.f);
    if(abs(k)>1.8f)continue;
    float beam=ss(1.8f,.05f,abs(k))*(.28f+.8f*sq(noise(k*9+12+u*.2f,1.8f))+.28f*noise(k*40+22,u*.66f));
    C add=C{70,45,21}*(beam*gain*sq(1-ddy/raySpan));
    int n=y*W+x;screen[n]=screen[n]+add;
    if(x+1<W)screen[n+1]=screen[n+1]+add;
   }
  }
  light(a,540,600,C{111,66,23},gain*.85f);light(a,150,150,C{135,105,61},gain*.9f);
 }else if(fxMode==2){
  P a=position(lx,ly); float amp=.45f+.18f*sinf(t*11)+.12f*cosf(t*19);
  light(a,230,210,amber,amp*.82f);light(a,60,70,gold,amp*1.3f);
 }else if(fxMode==3){
  dome(.010f*t,1.15f,DH*0.42f,CX,DH*0.35f,t);
 }else if(fxMode==4){
  for(int k=1;k<=85;k++){
   float z=rnd(k*91u);
   float ex=fract(rnd(k*19u)+.04f*sinf(t*1.6f+k))*DW;
   float ey=(1.f-fract(rnd(k*43u)+t*(.07f+.11f*z)))*DH;
   float r=2.2f+4.5f*z;
   light({ex,ey},r*2.4f,r*2.4f,amber,.58f);light({ex,ey},r,r,gold,.98f);
  }
 }else if(fxMode==5){
  float flash=expf(-sq((u-0.38f)*18.f))*0.35f + expf(-sq((u-0.76f)*22.f))*0.28f;
  if(flash>0.01f) light({CX,DH*0.14f},DW*0.82f,DH*0.30f,C{175,205,240},flash);
  for(int k=1;k<=240;k++){
   float z=0.4f+0.6f*rnd(k*53u);
   float rx=fract(rnd(k*17u)-t*0.18f*z)*(DW+200.f)-100.f;
   float ry=fract(rnd(k*89u)+t*(1.45f+0.8f*z))*(DH+200.f)-100.f;
   float lenR=42.f+65.f*z;
   line({rx,ry},{rx-lenR*0.18f,ry+lenR},1.4f+0.9f*z,C{195,222,245},0.32f+0.32f*z);
  }
 }else if(fxMode==6){
  for(int k=1;k<=18;k++){
   float bx=DW*0.08f+rnd(k*41u)*(DW*0.84f)+35.f*sinf(t*0.6f+k);
   float phase=fract(rnd(k*67u)+t*0.26f);
   float by=phase*(DH*0.85f)-140.f;
   float alpha=sinf(PI*phase)*0.62f;
   line({bx,by},{bx,by+300.f},10.f,gold,alpha*0.24f);
   line({bx,by+35.f},{bx,by+230.f},2.6f,cream,alpha*0.75f);
   light({bx,by+230.f},24,46,gold,alpha*0.95f);
  }
  light({CX,DH*0.08f},DW*0.76f,DH*0.28f,gold,0.42f+0.12f*sinf(t*2.5f));
 }else if(fxMode==7){
  for(int j=0;j<H;j++)for(int i=0;i<W;i++){
   C &c=screen[j*W+i];if(c.b<c.r+4||c.g<c.r+6)continue;
   float x=i/S,y=j/S;
   float n=noise(x*.089f+t*.8f,y*.32f-t*2.5f)+noise(x*.014f,y*.062f+t*.84f);
   float l=ss(1.36f,1.91f,n);
   c=c+C{78,84,74}*(l*sat((c.g-c.r)*.05f));
  }
 }
}

void cinema(int id,float u,float t,float motion){
 const int nx=90,ny=120;V prev[nx+1],row[nx+1];
 float ww=max(8.f,plate.w-4.f),hh=max(8.f,plate.h-4.f);
 float mag=max(DW/ww,DH/hh)*1.08f;
 float f=u*motion+.5f*(1-motion),forward=.26f*f,dx=-38.f*(f-.5f),dy=23.f*(f-.5f),bias=1.09f,cy=CY;
 switch(id){
  case 0:forward=.34f*f;dx=-76*(f-.4f);dy=-44*f;break;
  case 1:forward=.32f*f;dx=56*(f-.5f);dy=-34*f;break;
  case 2:forward=.26f*(1-f);cy=DH*.71f;dy=120*f-80;dx=38*f-16;break;
  case 3:forward=.12f+.28f*f;cy=DH*.44f;dx=-48*(f-.5f);break;
  case 4:forward=.36f+.28f*f;cy=DH*.44f;dx=-48*(f+.5f);break;
  case 5:forward=.36f*f;dy=96*f-42;cy=DH*.18f;dx=-48*(f-.5f);bias=1.15f;break;
  case 6:forward=.30f*(1-f);dx=76*(f-.5f);dy=-42*f;break;
  case 7:forward=.17f*f;dx=-68*(f-.4f);cy=DH*.34f;dy=42*(f-.5f);break;
 }
 auto position=[&](float x,float y){
  float depthZ=depth(id,x,y);
  float scale=bias/(1-forward*(.26f+.46f*depthZ));
  return P{CX+((x-.5f)*ww*mag+dx*depthZ)*scale,cy+((y-.5f)*hh*mag+(CY-cy)+dy*depthZ)*scale};
 };
 for(int j=0;j<=ny;j++){
  float y=j/float(ny);
  for(int i=0;i<=nx;i++){
   float x=i/float(nx);row[i]={position(x,y)*S,{2+x*ww,2+y*hh}};
   if(j&&i){tri(prev[i-1],prev[i],row[i]);tri(prev[i-1],row[i],row[i-1]);}
  }
  copy(row,row+nx+1,prev);
 }
 if(id==0){
  P pts[]={{.32f,.43f},{.33f,.63f},{.78f,.54f},{.59f,.46f},{.32f,.38f},{.43f,.34f},{.64f,.43f},{.74f,.45f},{.245f,.42f}};
  for(P p:pts){P a=position(p.x,p.y);float amp=.30f+.12f*sinf(t*9+p.x*121)+.1f*cosf(t*17+p.y*110);light(a,93,88,amber,amp*.62f);light(a,24,35,gold,amp*.95f);}
  light({CX*.76f+103*u,DH*.37f},920,550,C{33,62,99},.42f);
 }
 if(id==1||id==3||id==4||id==6||id==7){
  P a=(id==1)?position(.31f,.28f):(id==6)?position(.22f,.18f):(id==7)?position(.12f,.20f):position(.54f,.30f);
  float gain=.50f+.16f*sinf(3*u+.55f)+.03f*sinf(11*t);
  if(id==3)gain*=.55f+.45f*u;
  if(id==4)gain*=.94f+.18f*u;
  float raySpan=IS_LANDSCAPE?760.f:990.f;
  // Fast 2-pixel strided volumetric sunbeams with linear horizontal interpolation
  int yStart=max(0,int(a.y*S)),yEnd=min(H,int((a.y+raySpan)*S));
  for(int x=0;x<W;x+=2){
   float dx=x/S-a.x;
   for(int y=yStart;y<yEnd;y++){
    float dy=y/S-a.y, k=dx/(dy+150.f);
    if(abs(k)>1.8f)continue;
    float beam=ss(1.8f,.05f,abs(k))*(.28f+.8f*sq(noise(k*9+12+u*.2f,1.8f))+.28f*noise(k*40+22,u*.66f));
    C add=C{70,45,21}*(beam*gain*sq(1-dy/raySpan));
    int n=y*W+x;screen[n]=screen[n]+add;
    if(x+1<W)screen[n+1]=screen[n+1]+add;
   }
  }
  light(a,606,680,C{111,66,23},gain*.85f);light(a,595,18,C{76,51,24},gain*.38f);
  light(a,168,168,C{135,105,61},gain*.85f);
 }
 if(id==2){dome(.006f*t,.82f,DH*.28f,CX,DH*.34f,t);light({CX*1.05f,DH*.18f},730,318,C{47,71,103},.4f);}
 if(id==5){
  for(int j=0;j<H;j++)for(int i=0;i<W;i++){
   C &c=screen[j*W+i];if(c.b<c.r+4||c.g<c.r+6)continue;
   float x=i/S,y=j/S;
   float n=noise(x*.089f+t*.8f,y*.32f-t*2.5f)+noise(x*.014f,y*.062f+t*.84f);
   float l=ss(1.36f,1.91f,n);
   c=c+C{78,84,74}*(l*sat((c.g-c.r)*.05f));
  }
 }
}

struct Shot{
 int kind;float duration,base,yt,motion;bool clean;
 int symCount=3,symShape=0,camMode=0,fxMode=0,leftCount=100,rightCount=50;
 float lx=0.50f,ly=0.22f;
 C forceLeftCol{235,76,62}, forceRightCol{255,191,92};
 DuelMap dm;
 Sprite above,hero,small,brand,source,lblL,lblR;
};
void dust(float t,int mode){
 float wSpan=DW+360.f,hSpan=DH+240.f;
 for(int k=1;k<=240;k++){
  float z=rnd(547*k),a=rnd(k+927)*6.28f;
  float speed=24+z*z*137;float x=fract(rnd(k*17)+t*speed/wSpan)*wSpan-180.f;
  float y=fract(rnd(k*83)+t*(.003f-z*.016f))*hSpan-120.f+16*sinf(a+t);
  float rad=1.7f+5*sq(z)+19*powf(z,26);
  float b=(.30f+.16f*sinf(a+t*1.4f))*(1-.78f*ss(6,17,rad));
  if(mode>=10)b*=.39f;
  if(mode==5||mode==8)b*=.14f;
  if(mode==1||mode==7)b*=1.55f;
  light({x,y},rad,rad,gold,b);
 }
}
void frame(const Shot& s,float time,vector<RGB>& out){
 float u=sat(time/max(.05f,s.duration)),t=time+s.base;
 screen.assign(size_t(W)*size_t(H),bgDark);int id=s.kind;
 if(id==20)force_ratio(u,t,s.leftCount,s.rightCount,s.forceLeftCol,s.forceRightCol,s.lblL,s.lblR);
 else if(id==15)nav_duel(s.dm,u,t);
 else if(id>=10)nav(id-10,u,t);
 else if(id==8)night(u,t,s.symCount,s.symShape);
 else if(id==9)cinema_omni(u,t,s.motion,s.camMode,s.fxMode,s.lx,s.ly);
 else cinema(id,u,t,s.motion);
 dust(t,id);
 float tt=IS_LANDSCAPE?min(DH-235.f,max(DH*.54f,s.yt)):s.yt;
 float vigHalfW=DW*.64f,vigHalfH=DH*.58f;
 for(int j=0;j<H;j++){
  float y=j/S;
  float shade=s.clean?1:1-.54f*ss(IS_LANDSCAPE?280.f:410.f,95.f,abs(y-tt-36.f))-.42f*ss(DH*.74f,DH*1.02f,y);
  float top=s.clean?1:1-.26f*ss(DH*.24f,70.f,y);float vert=sq((y-CY)/vigHalfH);
  for(int i=0;i<W;i++){
   float vign=1-.33f*min(1.55f,vert+sq((i/S-CX)/vigHalfW));
   auto &p=screen[j*W+i];
   float d=sat(vign*top*shade);
   p=mixc(bgDark,p,d);
  }
 }
 if(!s.clean){
  float a=ss(-.02f,.24f,time)*ss(0.f,.19f,s.duration-time);if(s.base<.01f)a=ss(0.f,.19f,s.duration-time);
  float early=(s.base<.01f)?1:ss(.11f,.46f,time);
  float drift=1-ss(0.f,.54f,time);
  float y=tt+(IS_LANDSCAPE?26.f:42.f)*drift;bool has=s.above.w>4;
  if(s.brand.w>4){
   float by=IS_LANDSCAPE?92.f:222.f;
   ornament({CX,by-54.f},20,.033f*t,.94f);
   s.brand.draw(CX,by,.94f);
   line({CX-205.f,by},{CX-142.f,by},1.3f,gold,.83f);
   line({CX+142.f,by},{CX+205.f,by},1.3f,gold,.83f);
  }
  s.above.draw(CX,y-(IS_LANDSCAPE?52.f:64.f),a);
  float hy=y+(has?(IS_LANDSCAPE?60.f:78.f):0)+(IS_LANDSCAPE?18.f:28.f)*(1-early);
  s.hero.draw(CX,hy,a*early,1-.032f*(1-early),true,ss(.18f,1.38f,time));
  if(s.small.w>4)s.small.draw(CX,hy+(IS_LANDSCAPE?108.f:153.f),a*early);
  if(s.source.w>4)s.source.draw(CX,IS_LANDSCAPE?(DH-66.f):1527.f,a*.96f);
 }
 float fade=1-.25f*(1-ss(0.f,.105f,time))*(s.base>0&&id!=4&&id!=11);
 if(id==11)fade+=.25f*(1-ss(.02f,.3f,time));
 out.resize(size_t(W)*size_t(H));
 for(int i=0;i<W*H;i++){
  float v=(rnd(i+uint32_t(t*24)*505279u)-.5f)*3.6f;
  out[i]=rgb(screen[i]*fade+C{v,v,v});
 }
}

int main(int argc,char **argv){
 try{
  if(argc<15)throw runtime_error("Usage: film width height scene start duration y movement clean first count fps workers folder assets [plate_slot]");
  W=stoi(argv[1]);H=stoi(argv[2]);
  IS_LANDSCAPE=(W>H);
  if(IS_LANDSCAPE){S=H/1080.f;DW=W/S;DH=1080.f;}
  else{S=W/1080.f;DW=1080.f;DH=H/S;}
  CX=DW*.5f;CY=DH*.5f;
  gold=parseEnvRgb("ATHAR_ACCENT_RGB",gold);
  bgDark=parseEnvRgb("ATHAR_BG_RGB",bgDark);
  crimson=parseEnvRgb("ATHAR_SECONDARY_RGB",crimson);

  Shot s;
  s.kind=stoi(argv[3]);s.base=stof(argv[4]);s.duration=stof(argv[5]);s.yt=stof(argv[6]);s.motion=stof(argv[7]);s.clean=stoi(argv[8]);
  int first=stoi(argv[9]),count=stoi(argv[10]),fps=stoi(argv[11]),jobs=max(1,stoi(argv[12]));
  string dir=argv[13],cache=argv[14];
  string plateSlot=(argc>=16)?string(argv[15]):to_string(s.kind);

  s.symCount=parseEnvInt("ATHAR_SYM_COUNT",3,0,12);
  s.symShape=parseEnvInt("ATHAR_SYM_SHAPE",0,0,3);
  s.camMode=parseEnvInt("ATHAR_CAM_MODE",0,0,6);
  s.fxMode=parseEnvInt("ATHAR_FX_MODE",0,0,7);
  if(const char* lxy=getenv("ATHAR_LIGHT_XY")){
   float lx=0.50f,ly=0.22f;
   if(sscanf(lxy,"%f,%f",&lx,&ly)==2){s.lx=sat(lx);s.ly=sat(ly);}
  }
  s.forceLeftCol=parseEnvRgb("ATHAR_FORCE_LEFT_RGB",crimson);
  s.forceRightCol=parseEnvRgb("ATHAR_FORCE_RIGHT_RGB",gold);
  if(const char* fc=getenv("ATHAR_FORCE_COUNTS")){
   int lc=100,rc=50;
   if(sscanf(fc,"%d,%d",&lc,&rc)==2){s.leftCount=max(1,min(5000,lc));s.rightCount=max(1,min(5000,rc));}
  }

  if(!s.clean){
   s.above.load(dir+"/a.rgba");s.hero.load(dir+"/h.rgba");s.small.load(dir+"/b.rgba");s.source.load(dir+"/s.rgba");s.brand.load(dir+"/brand.rgba");
  }
  if(s.kind==20){
   s.lblL.load(dir+"/lbl_l.rgba");s.lblR.load(dir+"/lbl_r.rgba");
  }else if(s.kind==15){
   atlas(cache+"/relief.bin");
   s.dm.colA=gold; s.dm.colB=crimson;
   if(const char* md=getenv("ATHAR_MAP_DUEL")){
    float ax=0,ay=0,bx=0,by=0,mx=0,my=0,cd=205.f,z0=1.04f,z1=1.38f;
    if(sscanf(md,"%f,%f,%f,%f,%f,%f,%f,%f,%f",&ax,&ay,&bx,&by,&mx,&my,&cd,&z0,&z1)>=6){
     auto normCoord=[](float v){return (v>=0.f && v<=1.f)?((v-0.5f)*0.90f):max(-0.55f,min(0.55f,v));};
     s.dm.pA={normCoord(ax),normCoord(ay)};
     s.dm.pB={normCoord(bx),normCoord(by)};
     s.dm.pMeet={normCoord(mx),normCoord(my)};
     s.dm.compassDeg=cd;
     s.dm.zoom0=max(0.75f,min(2.2f,z0));
     s.dm.zoom1=max(0.75f,min(2.4f,z1));
    }
   }
   s.dm.lblA.load(dir+"/map_a.rgba");s.dm.lblB.load(dir+"/map_b.rgba");
   s.dm.lblMeet.load(dir+"/map_meet.rgba");s.dm.lblDir.load(dir+"/map_dir.rgba");
  }else if(s.kind>=10){
   atlas(cache+"/relief.bin");
   wp0.load(dir+"/wp0.rgba");if(wp0.w<=4)wp0.load(cache+"/wp0.rgba");
   wp1.load(dir+"/wp1.rgba");if(wp1.w<=4)wp1.load(cache+"/wp1.rgba");
   wp2.load(dir+"/wp2.rgba");if(wp2.w<=4)wp2.load(cache+"/wp2.rgba");
   northSp.load(cache+"/north.rgba");southSp.load(cache+"/south.rgba");
  }else if(s.kind!=8){
   string pBase=dir+"/"+plateSlot;
   ifstream conf(pBase+".size");
   if(!conf){pBase=cache+"/"+plateSlot;conf.open(pBase+".size");}
   int a=0,b=0;
   if(!(conf>>a>>b))throw runtime_error("No plate size at "+pBase);
   plate.load(pBase+".rgb",a,b);
  }
  vector<vector<RGB>> data(jobs);
  for(int i=0;i<count;i+=jobs){
   vector<thread> pool;
   int batch=min(jobs,count-i);
   for(int k=0;k<batch;k++)pool.emplace_back([&,k,i](){frame(s,(first+i+k)/float(fps),data[k]);});
   for(int k=0;k<batch;k++){pool[k].join();if(fwrite(data[k].data(),3,size_t(W)*size_t(H),stdout)!=size_t(W)*size_t(H))return 2;}
  }
  return 0;
 }catch(const exception& e){cerr<<e.what()<<endl;return 1;}
}
