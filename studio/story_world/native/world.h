#pragma once
// A place is data: this file only knows how to read shapes, light, air and camera from a scene file.
#include <fstream>
#include <sstream>
inline F ease(F x){x=cl(x);return x*x*x*(x*(x*6-15)+10);}
inline F sway(F t,int s){return (n2(t*.7f,s)-.5f)*1.2f+(n2(t*2.1f,s+9)-.5f)*.35f;}
struct Assets{Sky sky;Ocean oc;bool sea=false;F seaT=-9;struct Gr{V p,ax;int mode;F sp,am;Mesh m;struct At{V p,ax;F turn,lean,k;};vector<At> at;};vector<Gr*> G;struct Key{F k;V p,t;F fov,fd,ap;};vector<Key> K;struct Li{V p,c;F r,fl;};vector<Li> L;vector<Portal> PO;vector<Floating> FL;
 V sun=V(0,1,0),sunc=0.f,portalL=0.f,ambient=0.f,skyMul=V(1);F fog=0,fogH=8,mist=0,vol=0,volMax=40,g=.5f,stars=0,shake=1,roll=0;bool inside=false,ground=false;int bounces=1;Grade gr;V ax=V(.3f,.5f,.8f);F dA=0,dS=1,dF=8;V dC=0.f;int dseed=0,land=0;F slopeX=0,slopeZ=0;
 F gh(F x,F z){if(!ground)return 0;F lift=slopeX*(x-dC.x)+slopeZ*(z-dC.z);if(land){F d=sqrtf((x-dC.x)*(x-dC.x)+(z-dC.z)*(z-dC.z));return lift+dA*landform(land,x/dS,z/dS,dseed)*(dF>0?ss(dF,dF*3.5f+1,d):1)+(land==3?.16f:.07f)*(fbm2(x*.3f+dseed,z*.3f,5)-.5f);}return lift+dland(x,z);}
 F dland(F x,F z){F X=x/dS+dseed,Z=z/dS;F w=fbm2(X*.5f,Z*.5f,3);F n=n2(X+w*1.3f,Z*.55f+w*.7f);F r=1-fabsf(2*n-1);r=powf(r,1.7f);F n_=n2(X*2.7f+5,Z*1.6f+w);F r2=powf(1-fabsf(2*n_-1),1.5f)*.16f;F d=sqrtf((x-dC.x)*(x-dC.x)+(z-dC.z)*(z-dC.z));return dA*(r+r2)*ss(dF,dF*4.5f,d)+.10f*(fbm2(x*.25f,z*.25f,3)-.5f);}
 static M rot(V a,F an){a=norm(a);F c=cosf(an),s=sinf(an),q=1-c;M m;m.r[0]=V(c+a.x*a.x*q,a.x*a.y*q-a.z*s,a.x*a.z*q+a.y*s);m.r[1]=V(a.y*a.x*q+a.z*s,c+a.y*a.y*q,a.y*a.z*q-a.x*s);m.r[2]=V(a.z*a.x*q-a.y*s,a.z*a.y*q+a.x*s,c+a.z*a.z*q);return m;}
 struct Field{V at,clear;F rx=5,rz=0,smin=1,smax=1,lean=0,clump=0,clearR=0,gap=0,steep=1,wind=0;int count=0,seed=1,kinds=1;size_t first=0,last=0;};vector<Field> FD;Field field;V fogTint=1.f;F standY=0;size_t standFrom=0;
 // Copies stand on the land, turned and sized one by one, never in the camera's way, never under water.
 void settle(const Field&f){R r(f.seed*104729+7);vector<V> put;F reach=0;for(size_t g=f.first;g<f.last;g++)for(auto&t:G[g]->m.T)if(t.a.y*f.smin<4)reach=max(reach,sqrtf(t.a.x*t.a.x+t.a.z*t.a.z));F way=reach<.4f?reach:min(14.f,reach*f.smax+.5f);F cell=max(.5f,(f.rz>0?max(f.rx,f.rz):f.rx)*.13f);
  for(int i=0;i<f.count;i++)for(int k=0;k<14;k++){V p;if(f.rz>0){p.x=f.at.x+(r.f()*2-1)*f.rx;p.z=f.at.z+(r.f()*2-1)*f.rz;}else{F a=r.f()*2*PI,q=sqrtf(r.f())*f.rx;p.x=f.at.x+cosf(a)*q;p.z=f.at.z+sinf(a)*q;}
   if(f.clump>0&&r.f()>mix(1.f,ss(.44f,.60f,fbm2(p.x/cell+f.seed*3.1f,p.z/cell,3)),f.clump))continue;F dx=p.x-f.clear.x,dz=p.z-f.clear.z;if(f.clearR>0&&dx*dx+dz*dz<f.clearR*f.clearR)continue;p.y=gh(p.x,p.z);if(sea&&p.y<.12f)continue;F e=.4f;F sl=max(fabsf(gh(p.x+e,p.z)-p.y),fabsf(gh(p.x,p.z+e)-p.y))/e;if(sl>f.steep)continue;
   bool bad=false;for(size_t j=0;j+1<K.size()&&!bad;j++)for(int s=0;s<=12&&!bad;s++){V c=mix(K[j].p,K[j+1].p,s/12.f);F x=c.x-p.x,z=c.z-p.z;bad=x*x+z*z<way*way;}if(!bad&&f.gap>0)for(auto&q:put){F x=q.x-p.x,z=q.z-p.z;if(x*x+z*z<f.gap*f.gap){bad=true;break;}}if(bad)continue;
   put.push_back(p);F a=r.f()*6.283f;G[f.first+(size_t)(r.f()*.9999f*(f.last-f.first))]->at.push_back({p,V(cosf(a),0,sinf(a)),r.f()*6.283f,f.lean*(r.f()*2-1),mix(f.smin,f.smax,r.f())});break;}
  fprintf(stderr,"%zu of %d placed\n",put.size(),f.count);}
 Shot make(const char*path,F dur){std::ifstream f(path);std::string ln;G.push_back(new Gr{V(0),V(0,1,0),0,0,0,{}});Gr*c=G[0];if(!f){fprintf(stderr,"no scene\n");exit(1);}
  while(getline(f,ln)){std::istringstream s(ln);std::string k;if(!(s>>k))continue;auto v=[&]{V a;s>>a.x>>a.y>>a.z;return a;};auto n=[&]{F a;s>>a;return a;};int m=0;auto tn=[&]{F a=n(),b=n(),e=n();return mul(rx(-e),mul(rz(-b),ry(-a)));};auto mt=[&]{int b,t;s>>b>>t;m=b+100*t;};
   if(k=="recipe"){Recipe q;q.a=v();q.b=v();q.glow=v();q.top=v();q.pat=(int)n();q.size=n();q.rough=n();q.f0=n();q.bump=n();q.tr=n();q.glowShare=n();q.topFrom=n();q.topRough=n();q.metal=n()>0;RECIPE.push_back(q);}
   else if(k=="medium"){fogTint=v();}
   else if(k=="stand"){F x=n(),z=n();standY=gh(x,z);standFrom=c->m.T.size();}
   else if(k=="stood"){for(size_t i=standFrom;i<c->m.T.size();i++)c->m.T[i].a.y+=standY;}
   else if(k=="ball"){mt();V p=v();F R_=n();c->m.grid(96,60,[&](F u,F w){F a=-u*2*PI,b=(w-.5f)*PI;return p+V(cosf(b)*cosf(a),sinf(b),cosf(b)*sinf(a))*R_;},[&](F u,F w,V,F&U,F&W){U=u*6;W=w*3;},m);}
   else if(k=="plant"){Growth g;mt();g.wood=m;V p=v();g.height=n();g.radius=n();g.levels=(int)n();g.branches=(int)n();g.angle=n();g.droop=n();g.wander=n();g.from=n();g.ratio=n();g.cone=n();mt();g.leaf=m;g.kind=(int)n();g.lsize=n();g.leaves=(int)n();g.langle=n();g.seed=(int)n();Grower(c->m,g).run(p);}
   else if(k=="scatter"){Field q;q.at=V(n(),0,0);q.at.z=n();q.rx=n();q.rz=n();q.count=(int)n();q.smin=n();q.smax=n();q.lean=n();q.clump=n();q.clear=V(n(),0,0);q.clear.z=n();q.clearR=n();q.gap=n();q.steep=n();q.wind=n();q.seed=(int)n();q.kinds=(int)n();field=q;c=new Gr{V(0),V(0,1,0),5,0,0,{}};c->sp=q.wind;G.push_back(c);field.first=G.size()-1;}
   else if(k=="variant"){c=new Gr{V(0),V(0,1,0),5,field.wind,0,{}};G.push_back(c);}
   else if(k=="scattered"){field.last=G.size();FD.push_back(field);c=G[0];}
   else if(k=="tint"){TINT.push_back(v());}
   else if(k=="sky"){sky.sun=norm(v());sun=sky.sun;sky.zen=v();sky.hor=v();sky.glow=v();sky.cloudlit=v();sky.cloudamb=v();sky.cover=n();sky.windoff=n();}
   else if(k=="sun"){sunc=v();}else if(k=="air"){fog=n();fogH=n();mist=n();vol=n();volMax=n();g=n();}
   else if(k=="inside"){inside=true;portalL=v();ambient=v();skyMul=v();bounces=2;}
   else if(k=="window"){Portal p;p.c=v();p.a=v();p.b=v();p.n=v();PO.push_back(p);}
   else if(k=="stars"){stars=n();ax=v();}
   else if(k=="grade"){gr.exp=n();gr.sat=n();gr.con=n();gr.bloom=n();gr.vig=n();gr.gain=v();gr.lift=v();}
   else if(k=="key"){Key q;q.k=n();q.p=v();q.t=v();q.fov=n();q.fd=n();q.ap=n();K.push_back(q);}
   else if(k=="shake"){shake=n();roll=n();}
   else if(k=="light"){Li l;l.p=v();l.c=v();l.r=n();l.fl=n();if(n()>0)l.p.y+=gh(l.p.x,l.p.z);L.push_back(l);}
   else if(k=="dunes"){ground=true;dA=n();dS=n();dF=n();dC=v();dseed=(int)n();F R_=n();land=(int)n();slopeX=n();slopeZ=n();int gm=SAND;{int b,t;if(s>>b>>t)gm=b+100*t;}c->m.grid(620,620,[&](F u,F w){auto q=[&](F s){s=2*s-1;return s*(.22f+.78f*fabsf(s)*sqrtf(fabsf(s)))*R_;};F x=dC.x+q(u),z=dC.z+q(1-w);return V(x,gh(x,z),z);},[](F,F,V q,F&U,F&W){U=q.x;W=q.z;},gm);}
   else if(k=="track"){int q=(int)n();F d=0;V pr;for(int i=0;i<q;i++){V a;a.x=n();a.z=n();a.y=0;if(i)d+=len(a-pr);pr=a;a.y=d;TRACK.push_back(a);}}
   else if(k=="floating"){Floating q;q.kind=(int)n();q.amount=n();q.wind=v();FL.push_back(q);}
   else if(k=="group"){V p=v(),a=v();int md=(int)n();F sp=n(),am=n();c=new Gr{p,a,md,sp,am,{}};G.push_back(c);}
   else if(k=="box"){mt();V p=v(),h=v();M q=tn();c->m.box(p,h,m,q);}
   else if(k=="lathe"){mt();V p=v();M rt=tn();int sg=(int)n();int q=(int)n();vector<F> r(q),y(q);for(int i=0;i<q;i++){r[i]=n();y[i]=n();}c->m.lathe(p,[&](F t,F&R_,F&Y){F z=t*(q-1);int i=min(q-2,(int)z);z-=i;auto at=[&](const vector<F>&w,int j){return w[max(0,min(q-1,j))];};auto cr=[&](const vector<F>&w){F p0=at(w,i-1),p1=w[i],p2=w[i+1],p3=at(w,i+2);return .5f*((2*p1)+(-p0+p2)*z+(2*p0-5*p1+4*p2-p3)*z*z+(-p0+3*p1-3*p2+p3)*z*z*z);};if(sg<0){R_=max(0.f,cr(r));Y=cr(y);}else{R_=mix(r[i],r[i+1],z);Y=mix(y[i],y[i+1],z);}},abs(sg),sg<0?q*7:(q-1)*2,m,rt);}
   else if(k=="torus"){mt();V p=v();F R_=n(),r=n();M q=tn();c->m.torus(p,q,R_,r,72,10,m);}
   else if(k=="tube"){mt();F a=n(),b=n();int q=(int)n();vector<V> P;for(int i=0;i<q;i++)P.push_back(v());c->m.tube(P,[=](F t){return mix(a,b,t);},10,m);}
   else if(k=="sea"){sea=true;F wd=n(),dx=n(),dz=n(),hg=n();oc.init(wd,norm(V(dx,0,dz)),hg);}
   else if(k=="rock"){mt();V p=v(),h=v();F sd=n();V cut[18];F off[18];for(int i=0;i<18;i++){F y=1-(i+.5f)/9,a=i*2.39996f+sd;F q=sqrtf(max(0.f,1-y*y));cut[i]=norm(V(q*cosf(a),y,q*sinf(a))+V(h1(i,(int)sd,1)-.5f,h1(i,(int)sd,2)-.5f,h1(i,(int)sd,3)-.5f)*.9f);off[i]=.62f+.34f*h1(i,(int)sd,4);}c->m.grid(150,90,[&](F u,F w){F a=-u*2*PI,b=(w-.5f)*PI;V d(cosf(b)*cosf(a),sinf(b),cosf(b)*sinf(a));V q=d*2.1f+V(sd*3.7f,sd,0);F r=1.06f;for(int i=0;i<18;i++){F x=dot(d,cut[i]);if(x>.05f)r=min(r,off[i]/x);}r*=.86f+.22f*fbm3(q,5)+.07f*fbm3(q*5,4);return p+V(d.x*h.x,d.y*h.y,d.z*h.z)*r;},[&](F u,F w,V q,F&U,F&W){U=q.x+q.z*.6f;W=q.y+q.z*.3f;},m);}
   else if(k=="cloth"){mt();V a=v(),b=v(),d=v(),e=v();F sag=n(),bl=n(),wr=n();V nn=norm(cross(b-a,d-a)+cross(e-d,e-b));int sd=(int)(a.x*7+b.z*13+d.y*5);c->m.grid(44,30,[&](F u,F w){V p=mix(mix(a,b,u),mix(d,e,u),w);F s1=sinf(u*PI),s2=sinf(w*PI);p.y-=sag*s1*(.35f+.65f*s2);p+=nn*(bl*s1*s2+wr*(fbm2(u*5+sd,w*3,4)-.5f)*(s1*.8f+.2f)+wr*.25f*sinf(u*34+4*n2(u*6,sd))*(1-w*.7f)*s1);return p;},[&](F u,F w,V,F&U,F&W){U=u*len(b-a);W=w*len(d-a);},m);}
   else if(k=="book"){V p=v();F a=n(),sc=n();Mesh b=book();M r=ry(a);for(Tri t:b.T){t.a=r*(t.a*sc)+p;t.e1=r*(t.e1*sc);t.e2=r*(t.e2*sc);t.na=r*t.na;t.nb=r*t.nb;t.nc=r*t.nc;c->m.T.push_back(t);}}
   else{fprintf(stderr,"unknown word: %s\n",k.c_str());exit(1);}}
  sky.sunc=sky.cloudlit;sky.gen();for(auto&f:FD)settle(f);for(auto*q:G)q->m.build();size_t T=0;for(auto*q:G)T+=q->m.T.size();fprintf(stderr,"%zu triangles, %zu groups\n",T,G.size());
  return [=](F t,Scene&S,Cam&C,Grade&g_){S.sky=&sky;if(sea){if(t<seaT||t-seaT>.03f){oc.step(t+20);seaT=t;}S.oc=&oc;}S.sun=sun;S.sunc=sunc;S.fog=fog;S.fogH=fogH;S.fogTint=fogTint;S.mist=mist;S.vol=vol;S.volMax=volMax;S.g=this->g;S.inside=inside;S.portalL=portalL;S.ambient=ambient;S.skyMul=skyMul;S.maxB=bounces;S.PO=PO;S.stars=stars;S.starAxis=ax;S.floating=&FL;g_=gr;
   for(auto*q:G)if(q->mode==5&&!q->m.B.empty())for(auto&a:q->at){Inst i;i.m=&q->m;F gust=q->sp?q->sp*((n2(t*.55f+a.p.x*.12f,a.p.z*.12f)-.5f)*.16f+.02f*sinf(t*(1.7f+a.turn*.2f)+a.turn*9)):0;i.r=mul(rot(V(.8f,0,.6f),gust),mul(rot(a.ax,a.lean),ry(a.turn)));i.p=a.p;i.k=a.k;S.I.push_back(i);}
   for(auto*q:G){if(q->mode==5)continue;Inst i;i.m=&q->m;F an=q->mode==1?q->sp*t:q->mode==2?q->am*sinf(q->sp*t)+q->am*.5f*sinf(q->sp*2.3f*t+1):q->mode==3?q->am*(n2(t*q->sp,q->p.x*9+3)-.5f)*2:0;i.r=q->mode&&q->mode<4?rot(q->ax,an):M();i.p=q->p;if(q->m.B.empty())continue;if(q->mode==4){F since=t-q->sp*dur;i.r=M();if(since<0)i.p.y-=500;else i.p.y+=q->am*(1-ease(since/.35f));}S.I.push_back(i);}
   for(size_t i=0;i<L.size();i++){F f_=1+L[i].fl*((n2(t*8,i*7+1)-.5f)*1.1f+(n2(t*19,i*5+2)-.5f)*.5f);V j=V(n2(t*6,i+31)-.5f,n2(t*7,i+41)-.5f,n2(t*6,i+51)-.5f)*(.03f*L[i].fl);S.L.push_back({L[i].p+j,L[i].c*f_,L[i].r});}
   F k=cl(t/dur);size_t i=0;while(i+2<K.size()&&k>K[i+1].k)i++;const Key&a=K[i],&b=K[i+1];F z=cl((k-a.k)/(b.k-a.k));z=K.size()==2?mix(z,ease(z),.65f):z*z*(3-2*z)*.5f+z*.5f;C.p=mix(a.p,b.p,z);C.t=mix(a.t,b.t,z);if(ground){F y=gh(C.p.x,C.p.z);C.p.y+=sea?max(0.f,y):y;}C.fov=mix(a.fov,b.fov,z);C.fd=mix(a.fd,b.fd,z);C.ap=mix(a.ap,b.ap,z);C.p+=V(sway(t,1),sway(t,2),sway(t,3))*(.03f*shake);C.t+=V(0,sway(t,5),sway(t,4))*(.05f*shake);C.roll=roll*sinf(t*.6f);};}
};
