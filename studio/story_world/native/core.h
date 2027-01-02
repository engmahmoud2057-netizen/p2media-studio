// CPU-only cinematic path tracer core: math, noise, mesh, BVH, ocean, sky.
#pragma once
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <complex>
#include <algorithm>
#include <functional>
#include <thread>
#include <atomic>
#include <string>
using std::vector; using std::min; using std::max;
typedef float F;
const F PI=3.14159265f;
struct V{F x,y,z; V(F a=0):x(a),y(a),z(a){} V(F a,F b,F c):x(a),y(b),z(c){}
 F operator[](int i)const{return (&x)[i];}};
inline V operator+(V a,V b){return V(a.x+b.x,a.y+b.y,a.z+b.z);} inline V operator-(V a,V b){return V(a.x-b.x,a.y-b.y,a.z-b.z);}
inline V operator*(V a,V b){return V(a.x*b.x,a.y*b.y,a.z*b.z);} inline V operator*(V a,F b){return V(a.x*b,a.y*b,a.z*b);} inline V operator*(F b,V a){return a*b;}
inline V operator/(V a,F b){return a*(1/b);} inline V operator-(V a){return V(-a.x,-a.y,-a.z);} inline V&operator+=(V&a,V b){a=a+b;return a;} inline V&operator*=(V&a,V b){a=a*b;return a;}
inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} inline V cross(V a,V b){return V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
inline F len(V a){return sqrtf(dot(a,a));} inline V norm(V a){F l=len(a);return l>0?a/l:V(0,1,0);}
inline F cl(F x,F a=0,F b=1){return x<a?a:x>b?b:x;} inline F mix(F a,F b,F t){return a+(b-a)*t;} inline V mix(V a,V b,F t){return a+(b-a)*t;}
inline F ss(F a,F b,F x){x=cl((x-a)/(b-a));return x*x*(3-2*x);} inline F fr(F x){return x-floorf(x);}
inline F lum(V c){return c.x*.2126f+c.y*.7152f+c.z*.0722f;} inline V vmin(V a,V b){return V(min(a.x,b.x),min(a.y,b.y),min(a.z,b.z));} inline V vmax(V a,V b){return V(max(a.x,b.x),max(a.y,b.y),max(a.z,b.z));}
inline V vexp(V a){return V(expf(a.x),expf(a.y),expf(a.z));}
struct M{V r[3]; M(){r[0]=V(1,0,0);r[1]=V(0,1,0);r[2]=V(0,0,1);} V operator*(V v)const{return V(dot(r[0],v),dot(r[1],v),dot(r[2],v));}
 V inv(V v)const{return r[0]*v.x+r[1]*v.y+r[2]*v.z;}};
inline M mul(const M&a,const M&b){M o;for(int i=0;i<3;i++)o.r[i]=b.r[0]*a.r[i].x+b.r[1]*a.r[i].y+b.r[2]*a.r[i].z;return o;}
inline M rx(F a){M m;m.r[1]=V(0,cosf(a),-sinf(a));m.r[2]=V(0,sinf(a),cosf(a));return m;}
inline M ry(F a){M m;m.r[0]=V(cosf(a),0,sinf(a));m.r[2]=V(-sinf(a),0,cosf(a));return m;}
inline M rz(F a){M m;m.r[0]=V(cosf(a),-sinf(a),0);m.r[1]=V(sinf(a),cosf(a),0);return m;}
struct R{uint64_t s; R(uint64_t a):s(a*0x9E3779B97F4A7C15ull+1){n();n();} uint32_t n(){s=s*6364136223846793005ull+1442695040888963407ull;uint32_t x=((s>>18)^s)>>27,r=s>>59;return (x>>r)|(x<<((-r)&31));} F f(){return (n()>>8)*(1.f/16777216);}};
inline uint32_t hh(int x,int y,int z){uint32_t h=x*374761393u+y*668265263u+z*2147483647u*3u;h=(h^(h>>13))*1274126177u;return h^(h>>16);}
inline F h1(int x,int y=0,int z=0){return (hh(x,y,z)&0xffffff)*(1.f/16777216);}
inline F n3(F x,F y,F z){int X=(int)floorf(x),Y=(int)floorf(y),Z=(int)floorf(z);x-=X;y-=Y;z-=Z;F u=x*x*(3-2*x),v=y*y*(3-2*y),w=z*z*(3-2*z);
 return mix(mix(mix(h1(X,Y,Z),h1(X+1,Y,Z),u),mix(h1(X,Y+1,Z),h1(X+1,Y+1,Z),u),v),mix(mix(h1(X,Y,Z+1),h1(X+1,Y,Z+1),u),mix(h1(X,Y+1,Z+1),h1(X+1,Y+1,Z+1),u),v),w);}
inline F n2(F x,F y){int X=(int)floorf(x),Y=(int)floorf(y);x-=X;y-=Y;F u=x*x*(3-2*x),v=y*y*(3-2*y);return mix(mix(h1(X,Y),h1(X+1,Y),u),mix(h1(X,Y+1),h1(X+1,Y+1),u),v);}
inline F fbm2(F x,F y,int o=4){F a=.5,s=0,t=0;for(int i=0;i<o;i++){s+=a*n2(x,y);t+=a;a*=.5;F X=x*1.6f-y*1.2f+3.1f;y=x*1.2f+y*1.6f+7.7f;x=X;}return s/t;}
inline F fbm3(V p,int o=4){F a=.5,s=0,t=0;for(int i=0;i<o;i++){s+=a*n3(p.x,p.y,p.z);t+=a;a*=.5;p=V(p.x*1.6f-p.z*1.2f+3.1f,p.y*2.03f+1.7f,p.x*1.2f+p.z*1.6f+5.3f);}return s/t;}
static int NT=max(1u,std::thread::hardware_concurrency());
inline void par(int n,const std::function<void(int)>&f){std::atomic<int> k{0};vector<std::thread> T;for(int i=0;i<NT;i++)T.emplace_back([&]{int j;while((j=k++)<n)f(j);});for(auto&t:T)t.join();}

struct Tri{V a,e1,e2,na,nb,nc; F u[3],v[3]; int m;};
struct Hit{F t=1e9,u=0,v=0; const Tri*tri=0; int inst=-1;};
typedef bool(*Cut)(const Tri&,F,F);
typedef float f4 __attribute__((ext_vector_type(4)));
struct Mesh{
 struct N4{f4 b[2][3];int id[4],c[4];void set(int k,V l,V h,int i,int n){b[0][0][k]=l.x;b[0][1][k]=l.y;b[0][2][k]=l.z;b[1][0][k]=h.x;b[1][1][k]=h.y;b[1][2][k]=h.z;id[k]=i;c[k]=n;}};struct TI{V a,e1,e2;};vector<N4> Q;vector<TI> X;
 vector<Tri> T; struct N{V lo,hi;int l,c;}; vector<N> B; Cut cut=0;
 void tri(V a,V b,V c,V na,V nb,V nc,F ua,F va,F ub,F vb,F uc,F vc,int m){Tri t;t.a=a;t.e1=b-a;t.e2=c-a;t.na=na;t.nb=nb;t.nc=nc;t.u[0]=ua;t.u[1]=ub;t.u[2]=uc;t.v[0]=va;t.v[1]=vb;t.v[2]=vc;t.m=m;if(len(cross(t.e1,t.e2))>1e-10f)T.push_back(t);}
 // parametric grid with smooth normals
 void grid(int nu,int nv,std::function<V(F,F)>P,std::function<void(F,F,V,F&,F&)>UV,int m,bool flat=false){
  vector<V> p((nu+1)*(nv+1)),n(p.size());vector<F> U(p.size()),W(p.size());auto id=[&](int i,int j){return j*(nu+1)+i;};
  for(int j=0;j<=nv;j++)for(int i=0;i<=nu;i++){V q=P(F(i)/nu,F(j)/nv);p[id(i,j)]=q;U[id(i,j)]=F(i)/nu;W[id(i,j)]=F(j)/nv;if(UV)UV(F(i)/nu,F(j)/nv,q,U[id(i,j)],W[id(i,j)]);}
  for(int j=0;j<=nv;j++)for(int i=0;i<=nu;i++){V a=p[id(min(i+1,nu),j)]-p[id(max(i-1,0),j)],b=p[id(i,min(j+1,nv))]-p[id(i,max(j-1,0))];n[id(i,j)]=norm(cross(a,b));}
  for(int j=0;j<nv;j++)for(int i=0;i<nu;i++){int a=id(i,j),b=id(i+1,j),c=id(i+1,j+1),d=id(i,j+1);V f=norm(cross(p[c]-p[a],p[d]-p[b]));
   tri(p[a],p[b],p[c],flat?f:n[a],flat?f:n[b],flat?f:n[c],U[a],W[a],U[b],W[b],U[c],W[c],m);tri(p[a],p[c],p[d],flat?f:n[a],flat?f:n[c],flat?f:n[d],U[a],W[a],U[c],W[c],U[d],W[d],m);}}
 void quad(V a,V b,V c,V d,int m,F su=0){F L=len(b-a),H=len(d-a);V n=norm(cross(b-a,d-a));tri(a,b,c,n,n,n,su,0,su+L,0,su+L,H,m);tri(a,c,d,n,n,n,su,0,su+L,H,su,H,m);}
 void box(V c,V h,int m,M r=M()){static int sd=0;F s=(++sd)*7.31f;V q[8];for(int i=0;i<8;i++)q[i]=c+r.inv(V(i&1?h.x:-h.x,i&2?h.y:-h.y,i&4?h.z:-h.z));
  int f[6][4]={{0,2,3,1},{4,5,7,6},{0,1,5,4},{2,6,7,3},{0,4,6,2},{1,3,7,5}};
  for(auto&k:f){V a=q[k[0]],b=q[k[1]],d=q[k[3]];if(len(b-a)>=len(d-a))quad(a,b,q[k[2]],d,m,s);else quad(b,q[k[2]],d,a,m,s);}}
 void tube(vector<V> P,std::function<F(F)>rad,int sides,int m,bool cap=true){int n=P.size();if(n<2)return;V up=fabsf(norm(P[1]-P[0]).y)>.9?V(1,0,0):V(0,1,0);vector<V> A(n),B(n);vector<F> L(n,0);
  for(int i=0;i<n;i++){V d=norm(P[min(i+1,n-1)]-P[max(i-1,0)]);A[i]=norm(cross(up,d));B[i]=cross(d,A[i]);up=B[i];if(i)L[i]=L[i-1]+len(P[i]-P[i-1]);}
  F Lt=max(L[n-1],1e-6f);static int sd=0;F s=(++sd)*3.17f;
  grid(sides,n-1,[&](F u,F v){int i=min(n-1,(int)lroundf(v*(n-1)));F a=-u*2*PI;F r=rad(L[i]/Lt);return P[i]+(A[i]*cosf(a)+B[i]*sinf(a))*r;},[&](F u,F v,V,F&U,F&W){int i=min(n-1,(int)lroundf(v*(n-1)));W=u*2*PI*rad(.5f);U=L[i]+s;},m);
  if(cap)for(int e=0;e<2;e++){int i=e?n-1:0;F r=rad(e);if(r<.004f)continue;V d=norm(e?P[n-1]-P[n-2]:P[0]-P[1]);for(int k=0;k<sides;k++){F a=k*2*PI/sides,b=(k+1)*2*PI/sides;V p=P[i]+(A[i]*cosf(a)+B[i]*sinf(a))*r,q=P[i]+(A[i]*cosf(b)+B[i]*sinf(b))*r;tri(P[i],p,q,d,d,d,0,0,r*cosf(a),r*sinf(a),r*cosf(b),r*sinf(b),m);}}}
 void rod(V a,V b,F r0,F r1,int sides,int m){vector<V>P;int k=max(1,(int)(len(b-a)/3));for(int i=0;i<=k;i++)P.push_back(mix(a,b,F(i)/k));tube(P,[=](F t){return mix(r0,r1,t);},sides,m);}
 // lathe around local y at c; profile r(t), y(t)
 void lathe(V c,std::function<void(F,F&,F&)>f,int nu,int nv,int m,M r=M()){F rm=.01f;for(int i=0;i<=nv;i++){F a,b;f(F(i)/nv,a,b);rm=max(rm,a);}
  grid(nu,nv,[&](F u,F v){F R,Y;f(v,R,Y);F a=u*2*PI;return c+r.inv(V(cosf(a)*R,Y,sinf(a)*R));},[&](F u,F v,V,F&U,F&W){F R,Y;f(v,R,Y);U=Y+R*.3f;W=u*2*PI*rm;},m);}
 void torus(V c,M r,F R0,F r0,int nu,int nv,int m){grid(nu,nv,[&](F u,F v){F a=u*2*PI,b=-v*2*PI;return c+r.inv(V(cosf(a)*(R0+r0*cosf(b)),r0*sinf(b),sinf(a)*(R0+r0*cosf(b))));},[&](F u,F v,V,F&U,F&W){U=u*2*PI*R0;W=v*2*PI*r0;},m);}
 void build(){B.clear();if(T.empty())return;vector<V> C(T.size()),lo(T.size()),hi(T.size());vector<int> I(T.size());
  for(size_t i=0;i<T.size();i++){V a=T[i].a,b=a+T[i].e1,c=a+T[i].e2;lo[i]=vmin(a,vmin(b,c));hi[i]=vmax(a,vmax(b,c));C[i]=(lo[i]+hi[i])*.5;I[i]=i;}
  B.reserve(T.size()*2);B.push_back(N());struct S{int n,a,b;};vector<S> st{{0,0,(int)T.size()}};
  while(!st.empty()){S s=st.back();st.pop_back();V l(1e9),h(-1e9),cl_(1e9),ch(-1e9);for(int i=s.a;i<s.b;i++){l=vmin(l,lo[I[i]]);h=vmax(h,hi[I[i]]);cl_=vmin(cl_,C[I[i]]);ch=vmax(ch,C[I[i]]);}
   B[s.n].lo=l;B[s.n].hi=h;int cnt=s.b-s.a;B[s.n].l=s.a;B[s.n].c=cnt;if(cnt<=3)continue;
   F best=1e30;int ba=-1,bb=0;for(int ax=0;ax<3;ax++){F w=ch[ax]-cl_[ax];if(w<1e-7f)continue;V bl[12],bh[12];int bc[12]={0};for(int k=0;k<12;k++){bl[k]=V(1e9);bh[k]=V(-1e9);}
    for(int i=s.a;i<s.b;i++){int k=min(11,(int)((C[I[i]][ax]-cl_[ax])/w*12));bc[k]++;bl[k]=vmin(bl[k],lo[I[i]]);bh[k]=vmax(bh[k],hi[I[i]]);}
    auto ar=[](V a,V b){V d=b-a;return d.x*d.y+d.y*d.z+d.z*d.x;};F la[12];int lc[12];V a(1e9),b(-1e9);int c=0;for(int k=0;k<11;k++){a=vmin(a,bl[k]);b=vmax(b,bh[k]);c+=bc[k];la[k]=c?ar(a,b):0;lc[k]=c;}
    a=V(1e9);b=V(-1e9);c=0;for(int k=11;k>0;k--){a=vmin(a,bl[k]);b=vmax(b,bh[k]);c+=bc[k];F cost=la[k-1]*lc[k-1]+(c?ar(a,b):0)*c;if(lc[k-1]&&c&&cost<best){best=cost;ba=ax;bb=k;}}}
   int m;if(ba<0)m=(s.a+s.b)/2;else{F w=ch[ba]-cl_[ba];m=std::partition(I.begin()+s.a,I.begin()+s.b,[&](int i){return min(11,(int)((C[i][ba]-cl_[ba])/w*12))<bb;})-I.begin();}
   if(m==s.a||m==s.b)m=(s.a+s.b)/2;int l0=B.size();B.push_back(N());B.push_back(N());B[s.n].l=l0;B[s.n].c=0;st.push_back({l0,s.a,m});st.push_back({l0+1,m,s.b});}
  vector<Tri> t2(T.size());for(size_t i=0;i<T.size();i++)t2[i]=T[I[i]];T.swap(t2);X.resize(T.size());for(size_t i=0;i<T.size();i++)X[i]={T[i].a,T[i].e1,T[i].e2};wide();}
 // four boxes per step with portable clang vectors (NEON here, SSE on Linux)
 void wide(){Q.clear();if(B[0].c){N4 q;for(int k=0;k<4;k++){q.set(k,V(1e30f),V(-1e30f),-1,0);}q.set(0,B[0].lo,B[0].hi,B[0].l,B[0].c);Q.push_back(q);return;}
  Q.reserve(B.size()/2);Q.push_back(N4());struct S{int b,q;};vector<S> st{{0,0}};while(!st.empty()){S s=st.back();st.pop_back();int c[4],n=2;c[0]=B[s.b].l;c[1]=c[0]+1;while(n<4){int bi=-1;F ba=-1;for(int i=0;i<n;i++)if(!B[c[i]].c){V d=B[c[i]].hi-B[c[i]].lo;F a=d.x*d.y+d.y*d.z+d.z*d.x;if(a>ba){ba=a;bi=i;}}if(bi<0)break;int l=B[c[bi]].l;c[bi]=l;c[n++]=l+1;}
   for(int k=0;k<4;k++){if(k>=n){Q[s.q].set(k,V(1e30f),V(-1e30f),-1,0);continue;}const N&x=B[c[k]];if(x.c)Q[s.q].set(k,x.lo,x.hi,x.l,x.c);else{int id=Q.size();Q.push_back(N4());Q[s.q].set(k,x.lo,x.hi,id,0);st.push_back({c[k],id});}}}}
 bool hit(V o,V d,F tmin,Hit&h,bool any=false)const{if(Q.empty())return false;auto inv=[](F x){return 1/(fabsf(x)<1e-9f?(x<0?-1e-9f:1e-9f):x);};const F iv[3]={inv(d.x),inv(d.y),inv(d.z)};const f4 ix=iv[0],iy=iv[1],iz=iv[2],ox=o.x*iv[0],oy=o.y*iv[1],oz=o.z*iv[2];const int sx=iv[0]<0,sy=iv[1]<0,sz=iv[2]<0;
  struct E{int id,c;F t;};E st[96];int sp=0;bool got=false;int n=0;for(;;){const N4&q=Q[n];f4 t0=__builtin_elementwise_max(__builtin_elementwise_max(q.b[sx][0]*ix-ox,q.b[sy][1]*iy-oy),__builtin_elementwise_max(q.b[sz][2]*iz-oz,(f4)tmin));f4 t1=__builtin_elementwise_min(__builtin_elementwise_min(q.b[1-sx][0]*ix-ox,q.b[1-sy][1]*iy-oy),__builtin_elementwise_min(q.b[1-sz][2]*iz-oz,(f4)h.t));t1*=1.000001f;
   int base=sp;for(int k=0;k<4;k++)if(t0[k]<=t1[k]&&q.id[k]>=0){E e{q.id[k],q.c[k],t0[k]};int j=sp++;while(j>base&&st[j-1].t<e.t){st[j]=st[j-1];j--;}st[j]=e;}
   for(;;){if(!sp)return got;E e=st[--sp];if(e.t>h.t)continue;if(!e.c){n=e.id;break;}
    for(int i=e.id;i<e.id+e.c;i++){const TI&t=X[i];V p=cross(d,t.e2);F det=dot(t.e1,p);if(fabsf(det)<1e-12f)continue;F id=1/det;V s=o-t.a;F u=dot(s,p)*id;if(u<0||u>1)continue;V qq=cross(s,t.e1);F v=dot(d,qq)*id;if(v<0||u+v>1)continue;F tt=dot(t.e2,qq)*id;if(tt>tmin&&tt<h.t){if(cut&&cut(T[i],u,v))continue;h.t=tt;h.u=u;h.v=v;h.tri=&T[i];got=true;if(any)return true;}}}}}
};
struct Inst{const Mesh*m; M r; V p; V lo=V(-1e9),hi=V(1e9);F k=1;/*size*/void bound(){if(m->B.empty())return;V a=m->B[0].lo,b=m->B[0].hi;lo=V(1e9);hi=V(-1e9);for(int i=0;i<8;i++){V q=r*(V(i&1?b.x:a.x,i&2?b.y:a.y,i&4?b.z:a.z)*k)+p;lo=vmin(lo,q);hi=vmax(hi,q);}}};

// ---------- FFT ocean: two cascades, inverted to plain height tiles ----------
typedef std::complex<F> C;
inline void fft(C*a,int n,int st){vector<C> t(n);for(int i=0;i<n;i++)t[i]=a[i*st];for(int i=1,j=0;i<n;i++){int b=n>>1;for(;j&b;b>>=1)j^=b;j|=b;if(i<j)std::swap(t[i],t[j]);}
 for(int L=2;L<=n;L<<=1){F an=2*PI/L;vector<C> w(L/2);for(int k=0;k<L/2;k++)w[k]=C(cosf(an*k),sinf(an*k));for(int i=0;i<n;i+=L)for(int k=0;k<L/2;k++){C u=t[i+k],v=t[i+k+L/2]*w[k];t[i+k]=u+v;t[i+k+L/2]=u-v;}}for(int i=0;i<n;i++)a[i*st]=t[i];}
struct Casc{int N;F L;vector<C> h0,A,B_;vector<F> H,J;F hmax=0;};
struct Ocean{Casc c[2];F chop=1.15f;
 void init(F wind,V wd,F rms,uint64_t seed=7){c[0].N=512;c[0].L=230;c[1].N=256;c[1].L=29;R r(seed);F kc=2*PI/29*3.5f,Lw=wind*wind/9.81f;double var=0;
  for(int q=0;q<2;q++){Casc&a=c[q];int N=a.N;a.h0.assign(N*N,C(0));a.A.resize(N*N);a.B_.resize(N*N);a.H.resize(N*N);a.J.resize(N*N);F dk=2*PI/a.L;
   for(int j=0;j<N;j++)for(int i=0;i<N;i++){F kx=(i<N/2?i:i-N)*dk,kz=(j<N/2?j:j-N)*dk,k=sqrtf(kx*kx+kz*kz);F g1=sqrtf(-2*logf(r.f()+1e-9f)),g2=2*PI*r.f();if(k<1e-5f||(q==0&&k>=kc)||(q==1&&k<kc))continue;F cs=(kx*wd.x+kz*wd.z)/k;F P=expf(-1/(k*k*Lw*Lw))/(k*k*k*k)*powf(fabsf(cs),2.f)*(cs<0?.07f:1)*expf(-k*k*.0004f);F am=sqrtf(P*.5f)*dk;a.h0[j*N+i]=C(g1*cosf(g2),g1*sinf(g2))*am;var+=2*am*am;}}
  F s=rms/sqrtf(var);for(auto&a:c)for(auto&x:a.h0)x*=s;}
 void step(F t){for(int q=0;q<2;q++){Casc&a=c[q];int N=a.N;F dk=2*PI/a.L;
   par(N,[&](int j){for(int i=0;i<N;i++){F kx=(i<N/2?i:i-N)*dk,kz=(j<N/2?j:j-N)*dk,k=sqrtf(kx*kx+kz*kz),w=sqrtf(9.81f*k);C e(cosf(w*t),sinf(w*t));C h=a.h0[j*N+i]*std::conj(e)+std::conj(a.h0[((N-j)%N)*N+(N-i)%N])*e;if(k<1e-6f)h=0;C I(0,1);C dx=k>0?I*h*(kx/k):C(0),dz=k>0?I*h*(kz/k):C(0);a.A[j*N+i]=h+I*dx;a.B_[j*N+i]=dz;}});
   for(auto*f:{&a.A,&a.B_}){par(N,[&](int j){fft(&(*f)[j*N],N,1);});par(N,[&](int i){fft(&(*f)[i],N,N);});}
   F cell=a.L/N;auto sm=[&](const vector<C>&f,F x,F z,bool im){F X=x/cell,Z=z/cell;int i=(int)floorf(X),j=(int)floorf(Z);F u=X-i,v=Z-j;i&=N-1;j&=N-1;int i1=(i+1)&(N-1),j1=(j+1)&(N-1);auto g=[&](int a_,int b_){const C&c_=f[b_*N+a_];return im?c_.imag():c_.real();};return mix(mix(g(i,j),g(i1,j),u),mix(g(i,j1),g(i1,j1),u),v);};
   par(N,[&](int j){for(int i=0;i<N;i++){F x=i*cell,z=j*cell,qx=x,qz=z;for(int k=0;k<4;k++){F dx=sm(a.A,qx,qz,1)*chop,dz=sm(a.B_,qx,qz,0)*chop;qx=mix(qx,x-dx,.8f);qz=mix(qz,z-dz,.8f);}a.H[j*N+i]=sm(a.A,qx,qz,0);
     F e=cell;F jx=(sm(a.A,qx+e,qz,1)-sm(a.A,qx-e,qz,1))/(2*e)*chop,jz=(sm(a.B_,qx,qz+e,0)-sm(a.B_,qx,qz-e,0))/(2*e)*chop,jc=(sm(a.A,qx,qz+e,1)-sm(a.A,qx,qz-e,1))/(2*e)*chop;a.J[j*N+i]=(1+jx)*(1+jz)-jc*jc;}});
   a.hmax=0;for(F h:a.H)a.hmax=max(a.hmax,fabsf(h));}}
 static F s(const Casc&a,const vector<F>&f,F x,F z){F q=a.N/a.L;x*=q;z*=q;int i=(int)floorf(x),j=(int)floorf(z),m=a.N-1;F u=x-i,v=z-j;i&=m;j&=m;int i1=(i+1)&m,j1=((j+1)&m)*a.N;j*=a.N;return mix(mix(f[j+i],f[j+i1],u),mix(f[j1+i],f[j1+i1],u),v);}
 F H(F x,F z)const{return s(c[0],c[0].H,x,z)+s(c[1],c[1].H,x*.96f-z*.28f,x*.28f+z*.96f);}
 F Hl(F x,F z)const{return s(c[0],c[0].H,x,z);}
 F J(F x,F z)const{return min(s(c[0],c[0].J,x,z),.25f+.75f*s(c[1],c[1].J,x*.96f-z*.28f,x*.28f+z*.96f));}
 V N(F x,F z,F d)const{F e=max(.06f,d*.0016f);F hx=H(x+e,z)-H(x-e,z),hz=H(x,z+e)-H(x,z-e);F k=cl(1-d/60)*.55f;if(k>0){F q=6.3f,f=.06f;auto g=[&](F a,F b){return s(c[1],c[1].H,(a*.8f+b*.6f)*q,(b*.8f-a*.6f)*q)/q;};hx+=k*(g(x+f,z)-g(x-f,z))*e/f;hz+=k*(g(x,z+f)-g(x,z-f))*e/f;}return norm(V(-hx,2*e,-hz));}
 F top()const{return c[0].hmax+c[1].hmax;}
 bool hit(V o,V d,F&t,F tmax)const{F T=top();F t0=0;if(o.y>T){if(d.y>=0)return false;t0=(T-o.y)/d.y;}else if(d.y>.02f&&o.y>H(o.x,o.z)+T)return false;if(t0>tmax)return false;
  F p=t0,pv=1e9;t=t0;for(int i=0;i<90;i++){V q=o+d*t;F g=q.y-H(q.x,q.z);if(g<.002f+t*.0004f){if(pv<1e8f&&g<0){F a=p,b=t;for(int k=0;k<4;k++){F m=(a+b)*.5f;V w=o+d*m;if(w.y<H(w.x,w.z))b=m;else a=m;}t=b;}return t<tmax;}p=t;pv=g;t+=max(g*.62f,.02f+t*.0022f);if(t>tmax||t>900)break;if(d.y>0&&q.y>T)return false;}
  if(d.y<-1e-4f){F z=-o.y/d.y;if(z<tmax&&z>t*.7f){t=z;return true;}}return false;}
};
// ---------- sky panorama with marched clouds ----------
struct Sky{int W=2048,Hh=1024;vector<V> P,Bl;V sun,sunc;F cover=.5f;V zen,hor,glow,cloudlit,cloudamb;F haze=1,windoff=0,broad=.25f;
 static F phase(F c,F g){return (1-g*g)/powf(1+g*g-2*g*c,1.5f)*.0796f;}
 V base(V d)const{F c=max(0.f,dot(d,sun)),y=max(d.y,0.f);V b=mix(hor,zen,powf(y,.45f));b+=glow*(powf(c,6)*broad+powf(c,40)*.6f+powf(c,400)*2.2f*haze)*expf(-y*2.2f);return b;}
 void gen(){P.assign(W*Hh,V());par(Hh,[&](int j){for(int i=0;i<W;i++){F th=(1-(j+.5f)/Hh)*PI-PI/2,ph=(i+.5f)/W*2*PI-PI;V d(cosf(th)*cosf(ph),sinf(th),cosf(th)*sinf(ph));if(d.y<-.02f){P[j*W+i]=base(V(d.x,0,d.z))*.8f;continue;}V b=base(d);F dy=max(d.y,.018f);
    F T=1;V L(0);F t0=900/dy,t1=2500/dy;int n=36;F dt=(t1-t0)/n;F c=dot(d,sun);F ph1=phase(c,.72f)*.75f+phase(c,-.15f)*.25f;
    auto den=[&](V p,int o){F h=(p.y-900)/1600;V q=V(p.x+windoff,p.y*1.7f,p.z)*.00052f;F f=fbm3(q,o);F w=fbm2(p.x*.00013f+4,p.z*.00013f,2);f=f+(w-.5f)*.5f-(1-cover);return max(0.f,f)*ss(0,.15f,h)*ss(1,.55f,h);};
    if(t0<60000)for(int k=0;k<n&&T>.02f;k++){V p=d*(t0+dt*(k+h1(i,j)));F r=den(p,6);if(r<=0)continue;F od=0;for(int s=1;s<5;s++)od+=den(p+sun*(s*s*70.f),4)*(s*120.f);F st=min(dt,500.f)*r*.03f;F lt=expf(-od*.035f)+.25f*expf(-od*.008f);V S=cloudlit*(lt*ph1*9)+cloudamb*(.35f+.65f*(p.y-900)/1600);F tr=expf(-st);L+=S*(T*(1-tr));T*=tr;}
    F far=expf(-max(0.f,(1/dy-3))*.075f*haze);P[j*W+i]=mix(b,b*T+L,far);}});
  // small cosine-ish blurred copy for ambient and fog
  Bl.assign(64*32,V());vector<V> S(64*32,V());par(32,[&](int j){for(int i=0;i<64;i++){V s(0);for(int a=0;a<32;a++)for(int b=0;b<32;b++)s+=P[(j*32+a)*W+i*32+b];S[j*64+i]=s/1024;}});
  par(32,[&](int j){for(int i=0;i<64;i++){V D=dir((i+.5f)/64,(j+.5f)/32),s(0);F w=0;for(int a=0;a<32;a++)for(int b=0;b<64;b++){V e=dir((b+.5f)/64,(a+.5f)/32);F c=max(0.f,dot(D,e));c=c*c*c*c*c*c;c*=sqrtf(max(0.f,1-e.y*e.y));s+=S[a*64+b]*c;w+=c;}Bl[j*64+i]=s/w;}});}
 static V dir(F u,F v){F th=(1-v)*PI-PI/2,ph=u*2*PI-PI;return V(cosf(th)*cosf(ph),sinf(th),cosf(th)*sinf(ph));}
 static V look(const vector<V>&P,int W,int H,V d){F u=(atan2f(d.z,d.x)+PI)/(2*PI)*W-.5f,v=(1-(asinf(cl(d.y,-1,1))+PI/2)/PI)*H-.5f;int i=(int)floorf(u),j=(int)floorf(v);F a=u-i,b=v-j;auto g=[&](int x,int y)->const V&{x=(x%W+W)%W;y=y<0?0:y>=H?H-1:y;return P[y*W+x];};return mix(mix(g(i,j),g(i+1,j),a),mix(g(i,j+1),g(i+1,j+1),a),b);}
 V sky(V d)const{return look(P,W,Hh,d);} V amb(V d)const{return look(Bl,64,32,d);}
};
