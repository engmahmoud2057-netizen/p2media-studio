// Renders one written scene on the CPU. Nothing here chooses a place, a subject or a look.
#include "nature.h"
#include <chrono>
struct Tex{int w=0,h=0;vector<uint8_t>d;void load(const char*f){FILE*p=fopen(f,"rb");if(!p){fprintf(stderr,"no %s\n",f);exit(1);}fread(&w,4,1,p);fread(&h,4,1,p);d.resize(w*h*3);fread(d.data(),1,d.size(),p);fclose(p);}
 V at(F u,F v)const{u=cl(u)*(w-1.01f);v=cl(v)*(h-1.01f);int i=u,j=v;F a=u-i,b=v-j;auto g=[&](int x,int y){const uint8_t*q=&d[(y*w+x)*3];return V(q[0],q[1],q[2])/255.f;};V c=mix(mix(g(i,j),g(i+1,j),a),mix(g(i,j+1),g(i+1,j+1),a),b);return c*c*(c*.3f+V(.7f));}} tPage;
struct Surf{V alb=.5f,n,emis=0.f;F rough=.7f,f0=.04f,tr=0;bool metal=false;};
struct W2{F tone,gap,h;};
static W2 wood(F u,F v,F pw,F freq=1){W2 o;F s=0,g=0;if(pw>0){F q=v/pw;int i=(int)floorf(q);F f=q-i;s=h1(i,17);u+=s*53;F e=min(f,1-f)*pw;g=1-ss(.002f,.009f,e);F bl=3.3f+s*1.6f;F r=fr(u/bl)*bl;g=max(g,1-ss(.002f,.007f,min(r,bl-r)));v+=i*3.3f;}
 F a=fbm2(u*1.3f*freq,v*22*freq,4),b=n2(u*.9f*freq+9,v*5*freq);F ring=.5f+.5f*sinf(v*150*freq+b*16+a*5);F fine=n2(u*9*freq,v*260*freq);o.tone=(.72f+.5f*s)*(.55f+.55f*a+.18f*ring+.18f*fine);o.gap=g;o.h=a*.5f+ring*.18f+fine*.25f-g*2.2f;return o;}
static vector<V> TINT{V(1)};static vector<V> TRACK;
static F sandH(F x,F z,F rip){F w=3.2f*fbm2(x*.35f,z*.35f,3)+.7f*n2(x*1.7f,z*1.7f);F p=(x*.93f+z*.30f)*2*PI/.135f+w*5;F s=.5f+.5f*sinf(p+.55f*sinf(p));F am=ss(.25f,.6f,fbm2(x*.22f+9,z*.22f,3));F h=.0085f*rip*s*am+.0035f*rip*fbm2(x*9,z*9,3);
 for(size_t i=0;i+1<TRACK.size();i++){V a=TRACK[i],b=TRACK[i+1];V d=b-a;F L=sqrtf(d.x*d.x+d.z*d.z);F ux=d.x/L,uz=d.z/L,rx=x-a.x,rz=z-a.z;F al=rx*ux+rz*uz,pe=-rx*uz+rz*ux;if(al<-.4f||al>L+.4f||fabsf(pe)>1.6f)continue;for(int k=0;k<3;k++){F off=(k-1)*.62f,st=.78f;F q=al+a.y+k*.31f;F id=floorf(q/st);for(int j=0;j<1;j++){F cx=(q-(id+.5f)*st)+.10f*(h1((int)id,k)-.5f),cy=pe-off-.16f*(((int)id&1)?1:-1)-.10f*(h1((int)id,k+7)-.5f);F r=sqrtf(cx*cx*.8f+cy*cy*1.3f);h+=-.034f*ss(.125f,.05f,r)+.012f*ss(.11f,.145f,r)*ss(.21f,.155f,r);}}}return h;}
static Surf mat(int m,F u,F v,V p,V n,F dist,bool det){Surf s;s.n=n;auto bump=[&](std::function<F(F,F)>f,F k,F e=.004f){if(!det||dist>14)return;V t=norm(fabsf(n.y)<.9f?cross(V(0,1,0),n):V(1,0,0)),b=cross(n,t);F h=f(u,v);F a=(f(u+e,v)-h)/e,c=(f(u,v+e)-h)/e;s.n=norm(n-(t*a+b*c)*k*cl(1-dist/14));};
 auto wd=[&](V c0,V c1,F pw,F r,F bk,F fq=1){W2 w=wood(u,v,pw,fq);s.alb=mix(c0,c1,cl(w.tone*.9f))*(1-.85f*w.gap);s.rough=r+.12f*(w.tone-.5f);bump([&](F a,F b){return wood(a,b,pw,fq).h;},bk,.003f);};
 if(m>=RECIPE0){paint(RECIPE[m-RECIPE0],p,n,dist,det,s.alb,s.n,s.emis,s.rough,s.f0,s.tr,s.metal);return s;}
 F g=0;switch(m){
 case HULL:
 case DECK:{wd(V(.16f,.12f,.085f),V(.50f,.41f,.31f),.14f,.55f,.0035f);F wet=ss(.42f,.66f,fbm2(p.x*.55f,p.z*.8f,4));s.alb*=V(mix(1,.45f,wet));s.rough=mix(s.rough,.13f,wet);if(wet>.6f)s.n=norm(mix(s.n,n,.7f));}break;
 case WOODD:wd(V(.045f,.020f,.010f),V(.30f,.135f,.060f),0,.30f,.0012f,1.6f);break;
 case SPAR:wd(V(.13f,.085f,.05f),V(.42f,.29f,.18f),0,.5f,.002f);break;
 case BOATW:wd(V(.085f,.066f,.050f),V(.33f,.27f,.20f),.16f,.42f,.0022f,1.3f);s.alb*=V(.8f);break;
 case PANEL:wd(V(.11f,.055f,.028f),V(.36f,.20f,.105f),.19f,.45f,.0022f);break;
 case FLOOR_:wd(V(.07f,.045f,.03f),V(.28f,.19f,.125f),.17f,.42f,.003f);g=ss(.45f,.75f,fbm2(p.x*2.1f,p.z*2.1f));s.alb*=V(1-.45f*g);break;
 case RIB:wd(V(.055f,.036f,.024f),V(.23f,.155f,.10f),0,.7f,.006f);break;
 case WALLH:wd(V(.045f,.03f,.02f),V(.19f,.125f,.08f),.26f,.7f,.006f);break;
 case BARREL:{wd(V(.085f,.046f,.024f),V(.37f,.225f,.125f),.13f,.52f,.0035f);F st=fbm2(u*3,v*2.5f,4);s.alb*=V(mix(1,.4f,ss(.5f,.75f,st)));}break;
 case WHITEP:{F a=fbm2(u*2.1f,v*3,5),c=ss(.56f,.62f,fbm2(u*6+3,v*6,5)*.75f+a*.25f);s.alb=mix(V(.58f,.56f,.50f)*(.75f+.35f*a),V(.16f,.11f,.075f),c);s.rough=.5f;bump([](F a,F b){return ss(.56f,.62f,fbm2(a*6+3,b*6,5)*.75f+fbm2(a*2.1f,b*3,5)*.25f);},-.002f,.01f);}break;
 case SAIL:{F su=fr(u/.62f);F seam=ss(.03f,.0f,min(su,1-su));F st=fbm2(u*.35f,v*.22f,5),f2=fbm2(u*2.6f,v*1.2f,4);s.alb=V(.60f,.54f,.43f)*(.62f+.6f*st)*(.85f+.25f*f2);s.alb*=V(1-.28f*seam);F mild=ss(.58f,.8f,fbm2(u*.9f+40,v*.6f,5));s.alb=mix(s.alb,V(.17f,.15f,.11f),.55f*mild);s.rough=.95f;s.f0=.02f;s.tr=.42f;if(dist<80){F e=.05f;auto f=[&](F a,F b){return fbm2(a*.8f+b*.25f,b*.55f,4)*1.0f+.05f*fbm2(a*5,b*3,2);};V t=norm(cross(V(0,1,.01f),n)),b=cross(n,t);F h=f(u,v);s.n=norm(n-(t*((f(u+e,v)-h)/e)+b*((f(u,v+e)-h)/e))*.55f);}}break;
 case ROPE:{F tw=fr(u*26+v*18);s.alb=V(.25f,.19f,.125f)*(.45f+.8f*sinf(tw*PI))*(.8f+.4f*n2(u*40,v*90));s.rough=.9f;if(det&&dist<6)s.n=norm(n+V(.5f*cosf(tw*2*PI),0,.0f)*.5f);}break;
 case BRASS:g=fbm2(u*14,v*14,4);s.metal=true;s.alb=mix(V(.72f,.48f,.19f),V(.20f,.15f,.08f),ss(.45f,.7f,g));s.rough=.22f+.4f*g;break;
 case IRON:g=fbm2(u*11,v*11,4);s.metal=g<.55f;s.alb=mix(V(.11f),V(.16f,.075f,.035f),ss(.45f,.62f,g));s.rough=.45f+.3f*g;break;
 case TIN:g=fbm2(u*30,v*30,3);s.metal=true;s.alb=V(.55f,.54f,.51f)*(.55f+.6f*g);s.rough=.22f+.2f*g;break;
 case CERAM:g=fbm2(p.x*9,p.z*9+p.y*3,4);s.alb=V(.74f,.71f,.63f)*(.82f+.25f*g);s.rough=.18f;break;
 case BREAD:g=fbm3(p*55,5);s.alb=mix(V(.24f,.115f,.042f),V(.56f,.34f,.15f),g);s.rough=.9f;if(det){F e=.0015f;V q=p*55;F h=fbm3(q,4);s.n=norm(n-V(fbm3(q+V(.1f,0,0),4)-h,fbm3(q+V(0,.1f,0),4)-h,fbm3(q+V(0,0,.1f),4)-h)*4.f);(void)e;}break;
 case CLOTH:{F a=fbm2(u*3,v*3,4),we=.5f+.25f*(sinf(u*900)+sinf(v*900));s.alb=mix(V(.055f,.065f,.085f),V(.13f,.145f,.17f),a)*(.8f+.3f*we);s.rough=.95f;s.f0=.02f;}break;
 case GLASS:s.alb=V(.012f,.03f,.018f);s.rough=.06f;s.f0=.06f;break;
 case INK:s.alb=V(.02f,.025f,.035f);s.rough=.08f;s.f0=.06f;break;
 case COVER:g=fbm2(u*60,v*60,4);s.alb=V(.13f,.04f,.025f)*(.6f+.7f*g);s.rough=.5f;break;
 case BALL:g=fbm2(u*18,v*9,4);{F r=ss(.014f,.012f,fabsf(p.y+.004f));s.alb=mix(V(.36f,.045f,.03f),V(.70f,.60f,.42f),r)*(.7f+.5f*g);F ch=ss(.63f,.68f,fbm2(u*60,v*30,4));s.alb=mix(s.alb,V(.33f,.21f,.12f),ch);s.rough=.3f;}break;
 case PAPER:{s.alb=tPage.at(u,1-v);s.rough=.85f;s.f0=.03f;}break;
 case SAND:{F g1=fbm2(p.x*.5f,p.z*.5f,4),g2=n2(p.x*140,p.z*140);s.alb=V(.56f,.40f,.25f)*(.78f+.35f*g1)*(.88f+.24f*g2);s.rough=.62f;s.f0=.035f;if(dist<60){F rip=1/(1+dist*dist/260);F e=max(.007f,dist*.0011f);F h=sandH(p.x,p.z,rip);F a=(sandH(p.x+e,p.z,rip)-h)/e,b=(sandH(p.x,p.z+e,rip)-h)/e;s.n=norm(n-V(a,0,b)*cl(1.3f-dist/60));if(dist<14&&g2>.93f)s.rough=.25f;}}break;
 case STONE:{F q=fbm2(u*1.3f,v*1.3f,5),tu=fr(u/.62f),tv=fr(v/.62f);F e=min(min(tu,1-tu),min(tv,1-tv))*.62f;F id=h1((int)floorf(u/.62f),(int)floorf(v/.62f));F gp=1-ss(.003f,.010f,e);s.alb=V(.40f,.34f,.27f)*(.55f+.5f*q+.3f*id)*(1-.75f*gp);s.rough=.30f+.35f*q;bump([](F a,F b){F x=fr(a/.62f),y=fr(b/.62f);F e=min(min(x,1-x),min(y,1-y))*.62f;return ss(.0f,.012f,e)*.8f+fbm2(a*7,b*7,3)*.5f;},.004f,.004f);}break;
 case PLASTER:{F q=fbm2(u*1.1f,v*1.1f,5),c=fbm2(u*6,v*6,4);s.alb=V(.62f,.53f,.41f)*(.62f+.45f*q)*(.85f+.25f*c);s.rough=.85f;bump([](F a,F b){return fbm2(a*5,b*5,4);},.008f,.01f);}break;
 case LEATHER:{F q=fbm2(u*40,v*40,4),b2=fbm2(u*5,v*5,3);s.alb=V(.52f)*(.55f+.5f*b2)*(.8f+.35f*q);s.rough=.42f+.2f*q;bump([](F a,F b){return fbm2(a*55,b*55,3);},.0006f,.002f);}break;
 case CARPET:{F a=fabsf(fr(u*1.6f)-.5f),b=fabsf(fr(v*1.6f)-.5f);F d=a+b;F r=ss(.02f,.0f,fabsf(fr(d*5)-.5f)-.22f);s.alb=mix(V(.20f,.022f,.018f),V(.42f,.26f,.11f),r*.75f)*(.75f+.4f*n2(u*300,v*300));if(fr(u*1.6f*4)<.06f)s.alb=s.alb*.7f;s.rough=.95f;s.f0=.02f;}break;
 case FLAME:s.alb=0.f;s.emis=V(60,27,7.5f);break;}
 return s;}

struct PL{V p,c;F r;}; struct Portal{V c,a,b,n;};
struct Floating{int kind;F amount;V wind;}; // what drifts or falls through the air: 0 dust 1 rain 2 snow 3 embers
struct Scene{const vector<Floating>*floating=0;vector<Inst> I;const Ocean*oc=0;const Sky*sky=0;V sun,sunc=0.f;vector<PL> L;vector<Portal> PO;V portalL=0.f;V ambient=0.f;F fog=0,fogH=8;V fogTint=1.f;F vol=0,volMax=40,g=.6f;F mist=0;F time=0;int maxB=2;V deep=V(.006f,.022f,.028f),sss=V(.02f,.11f,.10f);F foamK=1;bool inside=false;F stars=0;V starAxis=V(.3f,.5f,.8f);V skyMul=1.f;
 struct Nd{V lo,hi;int l,c;};vector<Nd> nd;vector<int> od;
 void bounds(){for(auto&q:I)q.bound();od.resize(I.size());for(size_t i=0;i<od.size();i++)od[i]=i;nd.clear();if(!I.empty()){nd.push_back({});split(0,0,(int)od.size());}}
 void split(int at,int a,int b){V lo(1e9),hi(-1e9),cl_(1e9),ch(-1e9);for(int i=a;i<b;i++){const Inst&q=I[od[i]];lo=vmin(lo,q.lo);hi=vmax(hi,q.hi);V c=(q.lo+q.hi)*.5f;cl_=vmin(cl_,c);ch=vmax(ch,c);}nd[at].lo=lo;nd[at].hi=hi;if(b-a<=2){nd[at].l=a;nd[at].c=b-a;return;}V e=ch-cl_;int x=e.x>e.y?(e.x>e.z?0:2):(e.y>e.z?1:2);int m=(a+b)/2;{auto half=[](V l,V h){V d=vmax(h-l,V(0));return d.x*d.y+d.y*d.z+d.z*d.x;};const int B=16;F best=1e30f,cut_=0;int ax=-1;for(int y=0;y<3;y++){if(e[y]<1e-5f)continue;V L[B],H[B];int n[B]={};for(int k=0;k<B;k++){L[k]=V(1e9);H[k]=V(-1e9);}for(int i=a;i<b;i++){const Inst&q=I[od[i]];int k=min(B-1,(int)(((q.lo[y]+q.hi[y])*.5f-cl_[y])/e[y]*B));n[k]++;L[k]=vmin(L[k],q.lo);H[k]=vmax(H[k],q.hi);}
   F right[B];V l(1e9),h(-1e9);int c=0;for(int k=B-1;k>0;k--){l=vmin(l,L[k]);h=vmax(h,H[k]);c+=n[k];right[k]=c?half(l,h)*c:1e30f;}l=V(1e9);h=V(-1e9);c=0;for(int k=0;k<B-1;k++){l=vmin(l,L[k]);h=vmax(h,H[k]);c+=n[k];if(!c)continue;F w=half(l,h)*c+right[k+1];if(w<best){best=w;ax=y;cut_=cl_[y]+e[y]*(k+1)/B;}}}
   if(ax>=0){int z=(int)(std::partition(od.begin()+a,od.begin()+b,[&](int i){return (I[i].lo[ax]+I[i].hi[ax])*.5f<cut_;})-od.begin());if(z>a&&z<b){m=z;x=-1;}}if(x>=0)std::nth_element(od.begin()+a,od.begin()+m,od.begin()+b,[&](int i,int j){return I[i].lo[x]+I[i].hi[x]<I[j].lo[x]+I[j].hi[x];});}int l=(int)nd.size();nd.push_back({});nd.push_back({});nd[at].l=l;nd[at].c=0;split(l,a,m);split(l+1,m,b);}
 bool trace(V o,V d,F tmin,F tmax,Hit&h,bool any=false)const{h.t=tmax;bool g=false;if(nd.empty())return false;V iv(1/(fabsf(d.x)<1e-9f?1e-9f:d.x),1/(fabsf(d.y)<1e-9f?1e-9f:d.y),1/(fabsf(d.z)<1e-9f?1e-9f:d.z));auto box=[&](V lo,V hi,F&t0){V a=(lo-o)*iv,b=(hi-o)*iv,mn=vmin(a,b),mx=vmax(a,b);t0=max(mn.x,max(mn.y,mn.z));F t1=min(mx.x,min(mx.y,mx.z));return t1>=max(t0,tmin)&&t0<=h.t;};
  struct E{int n;F t;};E st[96];int sp=0;F t0;if(!box(nd[0].lo,nd[0].hi,t0))return false;st[sp++]={0,t0};while(sp){E top=st[--sp];if(top.t>h.t)continue;const Nd&q=nd[top.n];if(q.c){for(int k=q.l;k<q.l+q.c;k++){int i=od[k];const Inst&z=I[i];if(q.c>1&&!box(z.lo,z.hi,t0))continue;V lo=z.r.inv(o-z.p)/z.k,ld=z.r.inv(d)/z.k;if(z.m->hit(lo,ld,tmin,h,any)){h.inst=i;g=true;if(any)return true;}}}
   else{F ta,tb;bool a=box(nd[q.l].lo,nd[q.l].hi,ta),b=box(nd[q.l+1].lo,nd[q.l+1].hi,tb);if(a&&b&&ta<=tb){st[sp++]={q.l+1,tb};st[sp++]={q.l,ta};}else{if(a)st[sp++]={q.l,ta};if(b)st[sp++]={q.l+1,tb};}}}return g;}
 F vis(V p,V d,F tm)const{Hit h;return trace(p,d,.002f,tm,h,true)?0.f:1.f;}
};
static V cone(V d,F a,R&r){V t=norm(fabsf(d.y)<.9f?cross(V(0,1,0),d):V(1,0,0)),b=cross(d,t);F q=sqrtf(r.f())*a,f=r.f()*2*PI;return norm(d+(t*cosf(f)+b*sinf(f))*q);}
static V cosd(V n,R&r){V t=norm(fabsf(n.y)<.9f?cross(V(0,1,0),n):V(1,0,0)),b=cross(n,t);F q=r.f(),f=r.f()*2*PI,s=sqrtf(q);return norm((t*cosf(f)+b*sinf(f))*s+n*sqrtf(1-q));}
static F ggx(V n,V v,V l,F ro,F f0,F&fr_){V h=norm(v+l);F nh=max(0.f,dot(n,h)),nl=max(0.f,dot(n,l)),nv=max(.02f,dot(n,v)),a=max(.0025f,ro*ro),a2=a*a;F d=nh*nh*(a2-1)+1;F D=a2/(PI*d*d),k=(ro+1)*(ro+1)/8;F G=1/((nl*(1-k)+k)*(nv*(1-k)+k))*.25f;fr_=f0+(1-f0)*powf(1-max(0.f,dot(h,v)),5);return D*G*nl;}
struct Out{V D=0.f,S=0.f,E=0.f,G=0.f,alb=0.f,n=0.f,lp=0.f;F z=900,mx=0;int inst=-1;F Tr=1;bool skip=false;};
static V radiance(const Scene&s,V o,V d,int dep,R&r,Out*out);
static void surfAt(const Scene&s,const Hit&h,V P,V d,bool det,Surf&S,V&ng){const Tri&t=*h.tri;const Inst&q=s.I[h.inst];F w=1-h.u-h.v;V n=norm(t.na*w+t.nb*h.u+t.nc*h.v),g=norm(cross(t.e1,t.e2));F u=t.u[0]*w+t.u[1]*h.u+t.u[2]*h.v,v=t.v[0]*w+t.v[1]*h.u+t.v[2]*h.v;V ld=q.r.inv(d);if(dot(g,ld)>0)g=-g;if(dot(n,g)<0)n=-n;S=mat(t.m%100,u,v,q.r.inv(P-q.p)/q.k,n,h.t,det);if(dot(S.n,ld)>-.02f)S.n=norm(S.n-ld*(dot(S.n,ld)+.03f));S.n=q.r*S.n;ng=q.r*g;if(t.m>=100){S.alb*=TINT[t.m/100];S.emis*=TINT[t.m/100];}}
static void direct(const Scene&s,V P,V ng,const Surf&S,V v,R&r,V&E,V&sp){auto add=[&](V l,V c){F nl=dot(S.n,l);if(nl>0&&dot(ng,l)>0){E+=c*(nl/PI);F f;F b=ggx(S.n,v,l,S.rough,S.f0,f);sp+=c*min(b,60.f)*(S.metal?S.alb:V(f));}else if(S.tr>0&&dot(ng,l)<0)E+=c*(S.tr*fabsf(dot(S.n,l))/PI);};
 if(lum(s.sunc)>0){V l=cone(s.sun,s.inside?.012f:.02f,r);if(l.y>-.02f){bool back=dot(ng,l)<0;if(!back||S.tr>0){F vi=s.vis(P+(back?-ng:ng)*.004f,l,900);if(vi>0)add(l,s.sunc*vi);}}}
 for(auto&L:s.L){V q=L.p+V(r.f()-.5f,r.f()-.5f,r.f()-.5f)*(2*L.r)-P;F d2=dot(q,q),dd=sqrtf(d2);V l=q/dd;if(dot(ng,l)<=0&&S.tr<=0)continue;if(s.vis(P+ng*.003f,l,dd-.09f)>0)add(l,L.c/max(d2,.004f));}
 if(!s.PO.empty()){int k=min((int)s.PO.size()-1,(int)(r.f()*s.PO.size()));const Portal&p=s.PO[k];V q=p.c+p.a*(r.f()*2-1)+p.b*(r.f()*2-1)-P;F d2=dot(q,q),dd=sqrtf(d2);V l=q/dd;F c=dot(p.n,-l);if(c>0&&dot(ng,l)>0&&s.vis(P+ng*.003f,l,dd*.999f)>0){F A=4*len(p.a)*len(p.b);add(l,s.portalL*(c*A/max(d2,.02f)*s.PO.size()));}}}
static V fogCol(const Scene&s,V d){V a=norm(V(d.x,max(.03f,d.y*.5f),d.z));return s.sky->amb(a)*s.fogTint;}
static F fogTau(const Scene&s,V o,V d,F t){F k=1/s.fogH;F a=expf(-max(0.f,o.y)*k);F b=d.y*k*t;F m=fabsf(b)<1e-3f?1:(1-expf(-cl(b,-30,30)))/b;return s.fog*t*a*min(m,20.f);}
static V water(const Scene&s,V P,V d,F t,int dep,R&r,V&alb,V&nn){V n=s.oc->N(P.x,P.z,t);F c=-dot(n,d);if(c<.02f){n=norm(n-d*(.04f+dot(n,d)));c=max(.02f,-dot(n,d));}nn=n;F ro=.05f+min(.22f,t*.0011f);F Fr=.02f+.98f*powf(1-c,5)/(1+6*ro);
 V rd=norm(d+n*(2*c)+V(r.f()-.5f,(r.f()-.5f)*.6f,r.f()-.5f)*(ro*.55f));if(rd.y<.015f)rd=norm(V(rd.x,.015f+.3f*fabsf(rd.y),rd.z));
 V am=s.sky->amb(V(0,1,0));V RL;Hit h;if(dep==0&&s.trace(P+n*.01f,rd,.01f,70,h)){V q=P+rd*h.t;Surf S;V ng;surfAt(s,h,q,rd,false,S,ng);V E(0),sp(0);direct(s,q,ng,S,-rd,r,E,sp);E+=s.sky->amb(S.n)*.55f;RL=S.alb*E+sp+S.emis*.25f;}else RL=s.sky->sky(rd)*s.skyMul;
 F J=s.oc->J(P.x,P.z),H=s.oc->H(P.x,P.z);F sunv=1;if(lum(s.sunc)>0)sunv=s.vis(P+V(0,.05f,0),cone(s.sun,.02f,r),120);
 V body=s.deep*am*6+s.sss*(am*.5f+s.sunc*.05f*sunv*powf(max(0.f,dot(d,norm(V(s.sun.x,0,s.sun.z)))),3))*ss(-.1f,1.6f,H+.4f*(1-c));
 F fr2;F b=ggx(n,-d,s.sun,ro+.03f,.02f,fr2);V gl=s.sunc*(min(b,40.f)*fr2*sunv);
 for(auto&L:s.L){V q=L.p-P;F d2=dot(q,q);V l=q/sqrtf(d2);F f3;F b2=ggx(n,-d,l,ro+.10f,.02f,f3);gl+=L.c/d2*(min(b2,40.f)*f3);body+=s.sss*L.c*(max(0.f,l.y)/d2*.15f);}
 F fo=ss(.62f,.28f,J)*.95f;
 if(fo>.01f){F k=fbm2(P.x*1.9f,P.z*1.9f,5)*.55f+fbm2(P.x*9+s.time*.3f,P.z*9,4)*.45f;fo=ss(1-fo*.92f,1.12f-fo*.55f,k+.12f);}
 V E=am*1.0f+s.sunc*(max(0.f,dot(n,s.sun))*.32f*sunv+.02f);for(auto&L:s.L){V q=L.p-P;F d2=dot(q,q);E+=L.c*(max(0.f,q.y/sqrtf(d2))/d2/PI);}
 alb=1.f;return mix(body*(1-Fr)+RL*Fr+gl,E*V(.72f,.76f,.78f),fo);}
static V starf(V d,V ax){V a=vmax(d,-d);int f=a.x>a.y?(a.x>a.z?0:2):(a.y>a.z?1:2);F m=(&a.x)[f];F u=(&d.x)[(f+1)%3]/m,v=(&d.x)[(f+2)%3]/m;V c(0);for(int l=0;l<3;l++){F sc=l==0?38:l==1?95:210;F x=u*sc,y=v*sc;int i=floorf(x),j=floorf(y);F k=h1(i*3+f*977+((&d.x)[f]<0?5003:0),j*7+l*131);F pr=l==0?.045f:l==1?.085f:.14f;pr*=.55f+1.5f*ss(.35f,.75f,fbm3(d*3.f+V(2),3))+1.6f*expf(-dot(d,norm(ax))*dot(d,norm(ax))*22);if(k<pr){F q=k/pr;F cx=.2f+.6f*h1(i+91,j+l*17),cy=.2f+.6f*h1(i+17*l,j+391);F dx=(x-i-cx)/sc,dy=(y-j-cy)/sc;F r2=(dx*dx+dy*dy)/(.00085f*.00085f*(l==0?1.9f:1));F b=(l==0?2.6f:l==1?.75f:.30f)*(.25f+q*q*q*1.3f);c+=mix(V(.65f,.80f,1.2f),V(1.2f,.92f,.70f),h1(j,i+5))*(b*expf(-r2));}}
 F bd=dot(d,norm(ax));F mw=expf(-bd*bd*16);F n=fbm3(d*4.5f+V(7),5),n2_=fbm3(d*11.f+V(3),4);F dk=ss(.50f,.66f,n2_)*expf(-bd*bd*60);c+=V(.060f,.056f,.074f)*(mw*max(0.f,n*2.6f-.95f)*(1-.8f*dk));return c;}
static V radiance(const Scene&s,V o,V d,int dep,R&r,Out*out){Hit h;bool g=s.trace(o,d,.001f,s.inside?60.f:dep?45.f:1500.f,h);F t=g?h.t:1e9f;bool w=false;if(s.oc&&(dep==0||d.y<0)){F tw;if(s.oc->hit(o,d,tw,min(t,900.f))){V P=o+d*tw;t=tw;w=true;}}
 F Tr=1;V fg(0);if(out){F tt=min(t,900.f);if(s.fog>0){Tr=expf(-fogTau(s,o,d,tt));if(s.mist>0){F a=0;for(int k=0;k<2;k++){F x=min(tt,120.f)*((k+r.f())/2);V q=o+d*x;F y=max(0.f,q.y);a+=ss(.42f,.78f,fbm3(V(q.x*.045f+s.time*.10f,y*.16f,q.z*.045f-s.time*.05f),4))*expf(-y*.30f);}Tr*=expf(-a/2*min(tt,120.f)*s.mist);}fg=fogCol(s,d)*(1-Tr);}
  if(s.vol>0&&!out->skip){F m=min(tt,s.volMax),x=m*r.f();V q=o+d*x;V l=cone(s.sun,.01f,r);if(s.vis(q,l,200)>0){F c=dot(d,s.sun);F ph=Sky::phase(c,s.g)*.8f+.02f;F du=.55f+.9f*fbm3(V(q.x*1.3f+s.time*.07f,q.y*1.3f-s.time*.03f,q.z*1.3f),3);fg+=s.sunc*(ph*s.vol*m*expf(-s.vol*x)*(s.inside?du:1.f));}for(auto&L:s.L){V u=L.p-q;F d2=max(.05f,dot(u,u));fg+=L.c*(s.vol*m*.05f/d2);}}
  out->G+=fg;out->Tr=Tr;out->z=tt;}
 if(w){V P=o+d*t,al,n;V c=water(s,P,d,t,dep,r,al,n);if(out){out->S+=c*Tr;out->alb=V(1);out->n=n;out->inst=-2;}return c;}
 if(!g){V c=s.sky->sky(d)*s.skyMul;if(s.stars>0&&d.y>-.02f)c+=starf(d,s.starAxis)*(s.stars*ss(-.02f,.16f,d.y));if(!s.inside){F k=dot(d,s.sun);c+=s.sunc*(ss(.99985f,.99995f,k)*6);}if(out){out->S+=c*(s.inside?1:mix(1,Tr,.85f));out->alb=V(1);out->n=-d;out->inst=-1;}return c;}
 V P=o+d*t;Surf S;V ng;surfAt(s,h,P,d,dep==0,S,ng);
 if(out&&out->skip){out->S+=S.emis*Tr;out->alb=S.metal?V(0.f):S.alb;out->n=S.n;out->inst=h.inst;out->lp=s.I[h.inst].r.inv(P-s.I[h.inst].p);return 0.f;}
 V E(0),sp(0);direct(s,P,ng,S,-d,r,E,sp);
 if(dep<s.maxB){V dn=cosd(S.n,r);bool fl=S.tr>0&&r.f()<.5f;if(fl)dn=-dn;F k=S.tr>0?(fl?2*S.tr:2.f):1.f;if(fl||dot(dn,ng)>0){V L=radiance(s,P+(fl?-ng:ng)*.003f,dn,dep+1,r,0);F l=lum(L);if(l>14)L=L*(14/l);E+=L*k;}}
 else E+=s.inside?s.ambient:s.sky->amb(S.n)*.55f;
 if(dep==0&&(S.metal||S.rough<.56f)){F c=max(0.f,-dot(S.n,d));V fr_=S.metal?S.alb:V(S.f0+(1-S.f0)*powf(1-c,5)*(1-S.rough*.8f));F p=cl(lum(fr_)*1.6f,.12f,1);if(r.f()<p){V rd=cone(norm(d+S.n*(2*c)),S.rough*S.rough*1.3f,r);if(dot(rd,ng)>0){V L=radiance(s,P+ng*.003f,rd,s.maxB,r,0);F l=lum(L);if(l>12)L=L*(12/l);sp+=L*fr_/p;}}}
 V al=S.metal?V(0.f):S.alb;if(out){out->D+=E*Tr;out->E+=sp*Tr;out->S+=S.emis*Tr;out->alb=al;out->n=S.n;out->inst=h.inst;out->lp=s.I[h.inst].r.inv(P-s.I[h.inst].p);}
 return al*E+sp+(dep==0?S.emis:V(0.f));}

static V s_light(const Scene&s,V P,V toCam){V c=s.sky->amb(V(0,1,0))*.5f;if(s.inside)c=s.portalL*.12f+s.ambient;if(lum(s.sunc)>0&&s.vis(P,s.sun,200)>0)c+=s.sunc*(.12f+.9f*Sky::phase(-dot(toCam,s.sun),.55f));for(auto&l:s.L){V q=l.p-P;c+=l.c*(.25f/max(.05f,dot(q,q)));}return c;}
struct Cam{V p,t;F roll=0,fov=40,ap=0,fd=10;V f,r,u;void fin(){f=norm(t-p);r=norm(cross(f,V(0,1,0)));u=cross(r,f);V a=r*cosf(roll)+u*sinf(roll);u=u*cosf(roll)-r*sinf(roll);r=a;}
 bool proj(V q,F asp,F&x,F&y,F&z)const{V d=q-p;z=dot(d,f);if(z<.01f)return false;F k=tanf(fov*PI/360);x=dot(d,r)/(z*k*asp)*.5f+.5f;y=.5f-dot(d,u)/(z*k)*.5f;return true;}};
struct Grade{F exp=1,con=1,sat=1,vig=.55f,bloom=.07f;V lift=0.f,gain=1.f;};
static V aces(V c){auto f=[](F x){return cl((x*(2.51f*x+.03f))/(x*(2.43f*x+.59f)+.14f));};return V(f(c.x),f(c.y),f(c.z));}
static void blurG(vector<V>&a,int w,int h,F sg){int k=(int)ceilf(sg*2.5f);vector<F> g(k+1);F s=0;for(int i=0;i<=k;i++){g[i]=expf(-i*i/(2*sg*sg));s+=i?2*g[i]:g[i];}vector<V> b(a.size());par(h,[&](int y){for(int x=0;x<w;x++){V c=a[y*w+x]*g[0];for(int i=1;i<=k;i++)c+=(a[y*w+max(0,x-i)]+a[y*w+min(w-1,x+i)])*g[i];b[y*w+x]=c/s;}});par(w,[&](int x){for(int y=0;y<h;y++){V c=b[y*w+x]*g[0];for(int i=1;i<=k;i++)c+=(b[max(0,y-i)*w+x]+b[min(h-1,y+i)*w+x])*g[i];a[y*w+x]=c/s;}});}
static inline F fexp(F x){x=1+max(x,-15.9f)*.0625f;x*=x;x*=x;x*=x;return x*x;}
static void atrous(vector<V>&a,const vector<Out>&g,int w,int h,int it,bool vol){vector<V> b(a.size());const F K[3]={.375f,.25f,.0625f};for(int q=0;q<it;q++){int st=1<<q;par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;V c0=a[i];F l0=lum(c0);V s=c0*(.375f*.375f);F W=.375f*.375f;if(!vol&&g[i].inst<0){b[i]=c0;continue;}for(int dy=-2;dy<=2;dy++)for(int dx=-2;dx<=2;dx++){if(!dx&&!dy)continue;int X=x+dx*st,Y=y+dy*st;if(X<0||Y<0||X>=w||Y>=h)continue;int j=Y*w+X;F k=K[abs(dx)]*K[abs(dy)];F dz=fabsf(g[i].z-g[j].z)/(.02f*g[i].z*st+.01f);if(vol)k*=fexp(-dz*.25f);else{if(g[j].inst<0)continue;F nn=max(0.f,dot(g[i].n,g[j].n));nn*=nn;nn*=nn;nn*=nn;nn*=nn;F l=lum(a[j]);k*=nn*nn*fexp(-dz-fabsf(l-l0)/(.55f*sqrtf(l0*l+1e-4f)+.02f)*(q?1.1f:.5f));}s+=a[j]*k;W+=k;}b[i]=s/W;}});a.swap(b);}}
// haze has no fine detail, so it is smoothed at half size and laid back over the same depths
static void smoothHaze(vector<V>&a,const vector<Out>&g,int w,int h,int it){int W=w/2,H=h/2;vector<V> b(W*H);vector<Out> q(W*H);par(H,[&](int y){for(int x=0;x<W;x++){int i=2*y*w+2*x;b[y*W+x]=(a[i]+a[i+1]+a[i+w]+a[i+w+1])*.25f;q[y*W+x]=g[i];}});atrous(b,q,W,H,it,true);
 par(h,[&](int y){for(int x=0;x<w;x++){F fx=x*.5f-.25f,fy=y*.5f-.25f;int X=max(0,min(W-2,(int)floorf(fx))),Y=max(0,min(H-2,(int)floorf(fy)));F u=cl(fx-X),v=cl(fy-Y),z=g[y*w+x].z,T=0;V s(0);for(int k=0;k<4;k++){int j=(Y+(k>>1))*W+X+(k&1);F e=((k&1)?u:1-u)*((k>>1)?v:1-v)*fexp(-fabsf(q[j].z-z)/(.06f*z+.02f))+1e-5f;s+=b[j]*e;T+=e;}a[y*w+x]=s/T;}});}
typedef std::function<void(F t,Scene&,Cam&,Grade&)> Shot;
#include "world.h"
int main(int ac,char**av){ // renderer scene.txt page.tex|- seconds width height samples fps out|- [only these frames...]
 if(ac<9){fprintf(stderr,"bad arguments\n");return 2;}F dur=atof(av[3]);int w=atoi(av[4]),h=atoi(av[5]),SPP=atoi(av[6]);F fps=atof(av[7]);const char*fn=av[8];vector<int> only;for(int i=9;i<ac;i++)only.push_back(atoi(av[i]));
 if(getenv("NT"))NT=atoi(getenv("NT"));if(strcmp(av[2],"-"))tPage.load(av[2]);else{tPage.w=tPage.h=2;tPage.d.assign(12,205);}Assets A;Shot sh=A.make(av[1],dur);int nf=lroundf(dur*fps);FILE*f=strcmp(fn,"-")?fopen(fn,"wb"):stdout;if(!f)return 3;
 auto T0=std::chrono::steady_clock::now();vector<V> hD,hG,hE,hC;vector<Out> cg;Cam cc;vector<Inst> cI;vector<F> hN,hZ;vector<Out> pg;Cam pc;vector<Inst> pI;int cnt=0;F asp=F(w)/h;
 // Light changes slowly: each frame relights one pixel in RELIGHT and carries the rest over from where that surface was a frame ago.
 const int RELIGHT=getenv("RELIGHT")?max(1,atoi(getenv("RELIGHT"))):4;static const int TURN[4]={0,3,1,2};
 int warm=only.empty()?0:4;vector<int> list;if(only.empty())for(int i=0;i<nf;i++)list.push_back(i);else list=only;
 for(int fi:list){warm=only.empty()?(fi==0?5:0):4;for(int wi=warm;wi>=0;wi--){F t=fi/fps;if(wi==warm&&warm)hN.clear();Scene S;Cam c;Grade G;sh(t,S,c,G);S.time=t;c.fin();Cam c2;Scene S2;Grade g2;F shut=.5f/fps;sh(t+shut,S2,c2,g2);c2.fin();
  vector<Out> g(w*h);vector<V> D(w*h),Sp(w*h),Gv(w*h),Es(w*h);S.bounds();F k=tanf(c.fov*PI/360);
  vector<F> N(w*h,1);vector<uint8_t> kept(w*h,0);struct Past{V d=0.f,e=0.f,es=0.f;F n=0,WD=0,WG=0;};
  // follow a surface point back to where it was in the previous frame
  auto past=[&](int x,int y){Past q_;if(hN.empty())return q_;int i=y*w+x;V P;if(g[i].inst>=0&&g[i].inst<(int)pI.size())P=pI[g[i].inst].r*g[i].lp+pI[g[i].inst].p;else P=c.p+norm(c.f+c.r*((x+.5f)/w*2-1)*(k*asp)+c.u*((1-(y+.5f)/h*2)*k))*min(g[i].z,400.f);F X,Y,Z;if(!pc.proj(P,asp,X,Y,Z))return q_;X=X*w-.5f;Y=Y*h-.5f;int a=(int)floorf(X),b=(int)floorf(Y);F u=X-a,v=Y-b;F pz=len(P-pc.p);
   for(int q=0;q<4;q++){int xx=a+(q&1),yy=b+(q>>1);if(xx<0||yy<0||xx>=w||yy>=h)continue;int j=yy*w+xx;F ww=((q&1)?u:1-u)*((q>>1)?v:1-v)+1e-4f;if(fabsf(pg[j].z-pz)>.06f*pz+.02f)continue;q_.e+=hG[j]*ww;q_.WG+=ww;if(pg[j].inst!=g[i].inst||dot(pg[j].n,g[i].n)<.75f)continue;q_.d+=hD[j]*ww;q_.es+=hE[j]*ww;q_.WD+=ww;q_.n+=hN[j]*ww;}
   return q_;};
  par((w+31)/32*((h+31)/32),[&](int tl){int tx=tl%((w+31)/32)*32,ty=tl/((w+31)/32)*32;for(int y=ty;y<min(h,ty+32);y++)for(int x=tx;x<min(w,tx+32);x++){R r(((uint64_t)(cnt*8191+fi)<<32)^(y*w+x));int i=y*w+x;auto shade=[&](bool skip){const int spp=skip?max(1,SPP*3/5):SPP;V aD(0),aS(0),aE(0),aG(0),aA(0),aN(0);F az=0,zn=1e9,zx=0;V lp;int in=-1;
    for(int q=0;q<spp;q++){F sx=(q+r.f())/spp,sy=fr(q*.618034f+r.f()/spp*1.0f);F m=r.f();V p=mix(c.p,c2.p,m),ff=norm(mix(c.f,c2.f,m)),rr=norm(mix(c.r,c2.r,m)),uu=norm(mix(c.u,c2.u,m));V d=ff+rr*((x+sx)/w*2-1)*(k*asp)+uu*((1-(y+sy)/h*2)*k);
     if(c.ap>0){F z=c.fd;V fp=p+d*z;F an=r.f()*2*PI,ra=sqrtf(r.f())*c.ap;p=p+rr*(cosf(an)*ra)+uu*(sinf(an)*ra);d=fp-p;}d=norm(d);
     Out o;o.skip=skip;radiance(S,p,d,0,r,&o);auto cp=[](V v,F m){F l=lum(v);if(!(l<1e8f))return V(0.f);return l>m?v*(m/l):v;};aD+=cp(o.D,30);aS+=cp(o.S,S.inside?3.2f:9);aE+=cp(o.E,S.inside?7:12);aG+=cp(o.G,12);aA+=o.alb;aN+=o.n;az+=o.z;zx=max(zx,o.z);if(o.z<zn){zn=o.z;in=o.inst;lp=o.lp;}}
    F v=1.f/spp;D[i]=aD*v;Sp[i]=aS*v;Es[i]=aE*v;Gv[i]=aG*v;g[i].alb=aA*v;g[i].n=norm(aN);g[i].z=az*v;g[i].mx=in==-2?0:cl((zx/zn-1.10f)*6);g[i].inst=in;g[i].lp=lp;};
    if(hN.empty()||RELIGHT==1||TURN[(x&1)+2*(y&1)]%min(RELIGHT,4)==cnt%min(RELIGHT,4)){shade(false);continue;}
    shade(true);Past q=past(x,y);if((g[i].inst>=0&&q.WD<=.5f)||(S.vol>0&&q.WG<=.5f)){shade(false);continue;}
    kept[i]=1;if(q.WG>.05f)Gv[i]=S.vol>0?q.e/q.WG:mix(q.e/q.WG,Gv[i],.25f);if(g[i].inst>=0){D[i]=q.d/q.WD;Es[i]=q.es/q.WD;N[i]=q.n/q.WD;}}});
  const F cap=(S.inside?9.f:6.f)*(RELIGHT>1?.6f:1.f);
  if(!hN.empty())par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;if(kept[i])continue;Past q=past(x,y);if(q.WG>.05f)Gv[i]=mix(q.e/q.WG,Gv[i],S.inside?.12f:.25f);if(q.WD>.05f&&g[i].inst>=0){F n=min(q.n/q.WD+1,cap);N[i]=n;D[i]=mix(q.d/q.WD,D[i],1/n);Es[i]=mix(q.es/q.WD,Es[i],max(1/n,.22f));}}});
  vector<Out> og=pg;Cam oc_=pc;vector<Inst> oI=pI;hD=D;hG=Gv;hE=Es;hN=N;pg=g;pc=c;pI=S.I;cnt++;
  atrous(D,g,w,h,S.inside?5:4,false);atrous(Es,g,w,h,3,false);if(S.vol>0||S.mist>0)smoothHaze(Gv,g,w,h,S.inside?3:4);
  vector<V> C(w*h);par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;C[i]=(D[i]*g[i].alb+Sp[i]+Es[i]+Gv[i])*G.exp;}});
  {auto tm=[](V c){return c/(1+lum(c));};vector<V> N2(w*h);for(auto&c:C)c=tm(c);
   N2=C;par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;F m=0;for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<w&&Y<h)m=max(m,g[Y*w+X].mx);}if(m<=0)continue;F R_=c.ap>0?fabsf(c.ap*(1/max(.1f,c.fd)-1/max(.1f,min(g[i].z,400.f))))/(k)*h*.5f:0;F sg=.62f+min(1.6f,R_*.35f);V s(0);F W=0;int q=sg>1?3:2;for(int dy=-q;dy<=q;dy++)for(int dx=-q;dx<=q;dx++){int X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;F e=expf(-(dx*dx+dy*dy)/(2*sg*sg));s+=C[Y*w+X]*e;W+=e;}N2[i]=mix(C[i],s/W,m);}});C=N2;bool ok=hC.size()==C.size()&&cnt>1&&!(wi==warm&&warm);par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;N2[i]=C[i];if(!ok)continue;int b=i;for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;if(g[Y*w+X].z<g[b].z)b=Y*w+X;}
   F X,Y,Z;V P;if(g[i].inst>=0&&g[i].inst<(int)oI.size())P=oI[g[i].inst].r*g[i].lp+oI[g[i].inst].p;else P=c.p+norm(c.f+c.r*((x+.5f)/w*2-1)*(k*asp)+c.u*((1-(y+.5f)/h*2)*k))*min(g[i].z,400.f);if(!oc_.proj(P,asp,X,Y,Z))continue;X=X*w-.5f;Y=Y*h-.5f;int a=(int)floorf(X),e=(int)floorf(Y);if(a<0||e<0||a>=w-1||e>=h-1)continue;F u=X-a,v=Y-e;V q=mix(mix(hC[e*w+a],hC[e*w+a+1],u),mix(hC[(e+1)*w+a],hC[(e+1)*w+a+1],u),v);
   V m1(0),m2(0);int n=0;for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){int X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;V c_=C[Y*w+X];m1+=c_;m2+=c_*c_;n++;}m1=m1/n;m2=m2/n;V va=vmax(V(0.f),m2-m1*m1);V sd(sqrtf(va.x),sqrtf(va.y),sqrtf(va.z));q=vmax(m1-sd*1.1f,vmin(m1+sd*1.1f,q));N2[i]=mix(q,C[i],g[i].inst==-2?.45f:.22f);}});
   hC=N2;par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;V s=N2[i];if(x&&y&&x<w-1&&y<h-1){V l=(N2[i-1]+N2[i+1]+N2[i-w]+N2[i+w])*.25f;V q=s+(s-l)*(.5f*(1-g[i].mx));V lo=vmin(s,vmin(vmin(N2[i-1],N2[i+1]),vmin(N2[i-w],N2[i+w]))),hi=vmax(s,vmax(vmax(N2[i-1],N2[i+1]),vmax(N2[i-w],N2[i+w])));s=vmax(lo,vmin(hi,q));}C[i]=s/max(.03f,1-lum(s));}});}
  if(wi>0)continue;
  // each speck has a real place: it passes behind walls, is dark in shade, and softens when it is out of focus
  if(S.floating)for(size_t fl=0;fl<S.floating->size();fl++){const Floating&q=(*S.floating)[fl];static const F SPAN[4]={7,9,9,8},SIZE[4]={.0022f,.0016f,.006f,.004f},FALL[4]={-.02f,-8.5f,-.9f,.75f};static const int MOST[4]={2600,2400,1900,500};F sp=SPAN[q.kind];int count=(int)(MOST[q.kind]*q.amount);
   struct Dot{F x,y,dx,dy,r;V c;};vector<Dot> dots(count);par(count,[&](int i){dots[i].r=0;F a=h1(i,11+fl),b=h1(i,23+fl),e=h1(i,37+fl),s=.6f+.8f*h1(i,51+fl);V vel=q.wind+V(0,FALL[q.kind]*s,0);auto at=[&](F t){V p=V(a,b,e)*sp+vel*t;F w=q.kind==1?0:q.kind==0?.10f:.28f;p+=V(sinf(t*.9f*s+a*40),.5f*sinf(t*.7f*s+b*40),cosf(t*.8f*s+e*40))*w;return p;};
     auto wrap=[&](V p){auto f=[&](F v,F o){F z=(v-o)/sp+.5f;return o+((z-floorf(z))-.5f)*sp;};return V(f(p.x,c.p.x),f(p.y,c.p.y),f(p.z,c.p.z));};V P=wrap(at(t)),Q=P+(at(t+shut)-at(t));F X,Y,Z,X2,Y2,Z2;if(!c.proj(P,asp,X,Y,Z)||!c.proj(Q,asp,X2,Y2,Z2)||Z<.25f)return;int xi=(int)(X*w),yi=(int)(Y*h);if(xi<0||yi<0||xi>=w||yi>=h||g[yi*w+xi].z<len(P-c.p))return;
     F px=h/(2*k),r0=SIZE[q.kind]*(.6f+.9f*b)/Z*px,blur=c.ap>0?c.ap*fabsf(1/c.fd-1/Z)*px:0,r=max(.55f,r0+blur);V li=q.kind==3?V(9,3.1f,.6f)*(.5f+.5f*n2(t*5,i)):s_light(S,P,norm(c.p-P));F fade=ss(.25f,.8f,Z)*ss(sp*.5f,sp*.3f,len(P-c.p));dots[i]={X*w,Y*h,(X2-X)*w,(Y2-Y)*h,r,li*(G.exp*fade*min(1.f,r0*r0/(r*r)*1.6f)*(q.kind==1?.35f:q.kind==2?.9f:1.f))};});
   for(auto&o:dots){if(o.r<=0)continue;int steps=max(1,min(40,(int)(sqrtf(o.dx*o.dx+o.dy*o.dy)/max(.6f,o.r))));int R_=(int)ceilf(o.r*1.6f);for(int z=0;z<steps;z++){F cx=o.x+o.dx*z/steps,cy=o.y+o.dy*z/steps;for(int y=max(0,(int)cy-R_);y<=min(h-1,(int)cy+R_);y++)for(int x=max(0,(int)cx-R_);x<=min(w-1,(int)cx+R_);x++){F u=(x+.5f-cx)/o.r,v=(y+.5f-cy)/o.r,d2=u*u+v*v;if(d2<2.4f)C[y*w+x]+=o.c*(expf(-d2*1.4f)/(steps>1?sqrtf((F)steps):1.f));}}}}
  int bw=w/4,bh=h/4;vector<V> B(bw*bh);par(bh,[&](int y){for(int x=0;x<bw;x++){V s(0);for(int a=0;a<4;a++)for(int b=0;b<4;b++){V q=C[(y*4+a)*w+x*4+b];F l=lum(q);s+=q*min(1.f,8/(l+1e-3f));}B[y*bw+x]=s/16;}});vector<V> B2=B,B3=B;blurG(B,bw,bh,w*.004f);blurG(B2,bw,bh,w*.014f);blurG(B3,bw,bh,w*.045f);
  vector<uint8_t> o(w*h*3);par(h,[&](int y){for(int x=0;x<w;x++){int i=y*w+x;F bx=(x+.5f)/4-.5f,by=(y+.5f)/4-.5f;auto bl=[&](const vector<V>&q){int a=max(0,min(bw-2,(int)floorf(bx))),b=max(0,min(bh-2,(int)floorf(by)));F u=cl(bx-a),v=cl(by-b);return mix(mix(q[b*bw+a],q[b*bw+a+1],u),mix(q[(b+1)*bw+a],q[(b+1)*bw+a+1],u),v);};
    V c_=C[i]*(1-G.bloom*2.2f)+(bl(B)*.9f+bl(B2)*.75f+bl(B3)*.55f)*G.bloom;F dx=(x+.5f)/w-.5f,dy=(y+.5f)/h-.5f;c_*=V(1-G.vig*ss(.18f,.95f,sqrtf(dx*dx*1.5f+dy*dy)*1.25f));c_=aces(c_*.82f);F l=lum(c_);c_=vmax(V(0.f),mix(V(l),c_,G.sat));c_=c_*G.gain+G.lift*(1-l);for(int q=0;q<3;q++){F v=cl((&c_.x)[q]);v=v<.0031308f?v*12.92f:1.055f*powf(v,1/2.4f)-.055f;v=mix(v,v*v*(3-2*v),G.con-1+.0f);o[i*3+q]=(uint8_t)cl(v*255+h1(x,y,fi*3+q),0,255);}}});
  if(fwrite(o.data(),1,o.size(),f)!=o.size())return 4;fflush(f);}}
 fclose(f);fprintf(stderr,"frames %zu %.1fs\n",list.size(),std::chrono::duration<double>(std::chrono::steady_clock::now()-T0).count());}
