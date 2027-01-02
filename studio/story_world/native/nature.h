// What an author can describe instead of picking from a list: any surface, any ground, anything that grows.
#pragma once
#include "materials.h"
const int RECIPE0=40; // material ids from here on are the author's own surfaces
struct Recipe{V a=.3f,b=.5f,glow=0.f,top=0.f;int pat=0;F size=1,rough=.7f,f0=.04f,bump=0,tr=0,glowShare=1,topFrom=2,topRough=.8f;bool metal=false;};
static vector<Recipe> RECIPE;
struct Look{F tone=0,gap=0,h=0,id=0;};
// Every pattern is solid (made from the position in space), so it fits any shape without seams.
static Look pattern(const Recipe&r,V p,V n,F foot){Look o;V q=p/r.size;F w=max(.03f,1.2f*foot/r.size);switch(r.pat){
 case 1:{F f=fbm3(q*1.6f,5);o.tone=ss(.30f,.70f,f);o.h=f;o.id=f;}break;                                             // clouds: soil, snow, moss, rust
 case 2:{V g(q.x*2.4f,q.y*.22f,q.z*2.4f);F f=fbm3(g*1.5f,4),s=.5f+.5f*sinf((f*9+g.x+g.z)*3);o.tone=cl(.65f*f+.45f*s);o.h=o.tone;o.id=f;}break;  // grain: bark, wood, hanging ice
 case 3:{F s=q.y+1.5f*(fbm3(V(q.x*.30f,q.y*.4f,q.z*.30f),5)-.5f)*2;s=s*2.5f+1.1f*n2(s*1.7f,3);int i=(int)floorf(s);F f=fr(s);o.id=h1(i,91);o.tone=cl(.75f*o.id+.35f*fbm3(q*3,3));o.h=.6f*ss(0,.25f,f)+.4f*o.id;}break; // layers: cliffs, sediment
 case 4:{V c(floorf(q.x),floorf(q.y),floorf(q.z));F d1=9,d2=9;int id=0;for(int i=0;i<27;i++){int X=c.x+i%3-1,Y=c.y+i/3%3-1,Z=c.z+i/9-1;V s(X+h1(X,Y,Z),Y+h1(X+57,Y,Z),Z+h1(X,Y+113,Z));V e=s-q;F d=dot(e,e);if(d<d1){d2=d1;d1=d;id=hh(X,Y,Z+7)&0xffff;}else if(d<d2)d2=d;}F e=sqrtf(d2)-sqrtf(d1);o.gap=1-ss(0,w*2.2f,e);o.id=h1(id,5);o.tone=cl(.25f+.55f*o.id+.3f*(fbm3(q*4,3)-.3f));o.h=ss(0,.35f,e);}break; // cracks: dry mud, ice, scales, pebbles
 case 6:case 5:{bool brick=r.pat==5;V a=vmax(n,-n);F x,y;if(a.y>a.x&&a.y>a.z){x=q.x;y=q.z;}else if(a.x>a.z){x=q.z;y=q.y;}else{x=q.x;y=q.y;}F row=brick?2:1;int j=(int)floorf(y*row);if(brick)x+=(j&1)*.5f;int i=(int)floorf(x);F e=min(min(fr(x),1-fr(x)),min(fr(y*row),1-fr(y*row))/row);o.gap=brick?1-ss(w*.5f,w*1.1f,e):1-ss(.20f,.20f+w*.6f,e);o.id=h1(i,j+(a.y>a.x&&a.y>a.z?991:a.x>a.z?331:0));o.tone=cl(.2f+.6f*o.id+.3f*(fbm3(q*5,3)-.3f));o.h=(1-o.gap)+.25f*fbm3(q*9,3);}break; // tiles: brick, paving; panes: a regular grid of windows set in a wall
 default:{F f=fbm3(q*3,3);o.tone=.35f+.3f*f;o.h=f;o.id=f;}}
 return o;}
static void paint(const Recipe&r,V p,V n,F dist,bool det,V&alb,V&nn,V&emis,F&rough,F&f0,F&tr,bool&metal){F foot=dist*.0012f;Look k=pattern(r,p,n,foot);bool panes=r.pat==6;alb=panes?mix(r.a*(.7f+.5f*k.id),r.b*(.8f+.3f*k.tone),k.gap):mix(r.a,r.b,k.tone)*(1-.8f*k.gap);rough=panes?mix(.06f,r.rough,k.gap):cl(r.rough+.18f*(k.tone-.5f),.03f,1);f0=r.f0;tr=r.tr;metal=r.metal;
 if(lum(r.glow)>0&&k.id<=r.glowShare)emis=r.glow*((1-k.gap)*(.55f+.9f*fr(k.id*37.7f)));
 if(det&&r.bump>0&&dist<r.size*90+10){F e=max(r.size*.02f,foot);V t=norm(fabsf(n.y)<.9f?cross(V(0,1,0),n):V(1,0,0)),b=cross(n,t);F x=(pattern(r,p+t*e,n,foot).h-k.h)/e,y=(pattern(r,p+b*e,n,foot).h-k.h)/e;nn=norm(n-(t*x+b*y)*(r.bump*r.size*.35f));}
 if(r.topFrom<1.5f){F z=ss(r.topFrom-.13f,r.topFrom+.13f,nn.y*.35f+n.y*.65f+.30f*(fbm3(p/r.size*2.2f+V(5),4)-.5f));F f=fbm3(p*.9f,4);alb=mix(alb,r.top*(.86f+.28f*f),z);rough=mix(rough,r.topRough,z);emis=emis*(1-z);tr*=1-z;if(z>.5f){metal=false;nn=norm(mix(nn,n,.7f*z));}}}

// Ground: height of the land at a place. 0 dunes (kept in world.h) 1 hills 2 mountains 3 plain 4 craters
static F landform(int kind,F X,F Z,int seed){X+=seed*7.31f;Z+=seed*3.17f;if(kind==1)return cl(fbm2(X*1.3f,Z*1.3f,6)*1.9f-.45f,0,1.4f);
 if(kind==2){F h=0,a=.55f,w=1,x=X*1.15f+.35f*fbm2(X*2,Z*2,3),z=Z*1.15f+.35f*fbm2(Z*2+9,X*2,3);for(int i=0;i<7;i++){F n=1-fabsf(2*n2(x,z)-1);n*=n;h+=a*n*w;w=cl(n*1.5f);a*=.5f;F q=x*1.6f-z*1.2f+3.1f;z=x*1.2f+z*1.6f+7.7f;x=q;}return h*1.15f;}
 if(kind==4){F h=.18f*fbm2(X*1.5f,Z*1.5f,5);F a=.5f;for(int o=0;o<4;o++){F s=1<<o;F x=X*s*1.1f+o*19.3f,z=Z*s*1.1f+o*7.7f;int I=(int)floorf(x),J=(int)floorf(z);for(int k=0;k<9;k++){int i=I+k%3-1,j=J+k/3-1;F r=.16f+.26f*h1(i+o*71,j,3);if(h1(i,j+o*31,11)>.62f)continue;F dx=x-i-.5f-.5f*(h1(i,j,o+21)-.5f),dz=z-j-.5f-.5f*(h1(i,j,o+22)-.5f);F d=sqrtf(dx*dx+dz*dz)/r;if(d<2)h+=a*r*(d<1?(d*d*1.25f-.95f):.30f*expf(-(d-1)*3.6f));}a*=.5f;}return h+.35f;}
 return 0;}

// Growth: a stem that wanders, branches that leave it at an angle, and leaves on the last twigs. Trees, palms, grass, reeds, coral.
struct Growth{int wood=0,leaf=0,kind=0,levels=1,branches=6;F height=5,radius=.15f,angle=45,droop=0,wander=.2f,from=.3f,ratio=.5f,cone=0,lsize=.1f,langle=50;int leaves=0;int seed=1;};
struct Grower{Mesh&m;Growth g;R r;int room=70000;Grower(Mesh&m_,Growth g_):m(m_),g(g_),r(g_.seed*7919+13){}
 static V turnTo(V d,F ang,F az){V t=norm(fabsf(d.y)<.95f?cross(V(0,1,0),d):V(1,0,0)),b=cross(d,t);return norm(d*cosf(ang)+(t*cosf(az)+b*sinf(az))*sinf(ang));}
 void face(V a,V b,V c){if(room--<=0)return;V n=norm(cross(b-a,c-a));m.tri(a,b,c,n,n,n,0,0,1,0,.5f,1,g.leaf);}
 void leafAt(V p,V d){F s=g.lsize*(.7f+.6f*r.f());V side=norm(cross(d,V(r.f()-.5f,1,r.f()-.5f)));V up=cross(side,d);
  if(g.kind==0){V q=p+d*(s*.45f)+up*(s*.07f);F w=s*.30f;face(p,q+side*w,p+d*s);face(p,p+d*s,q-side*w);}
  else if(g.kind==1){face(p-side*(s*.045f),p+side*(s*.045f),p+d*s);}
  else if(g.kind==2){V c=p,e=d;F w=s*.022f;const int K=4;for(int i=0;i<K;i++){V e2=norm(e+V(0,-.30f-g.droop*.5f,0)*((i+1)/F(K)));V n=c+e2*(s/K);F a=w*(1-i/F(K)),b=w*(1-(i+1)/F(K));face(c-side*a,c+side*a,n+side*b);if(b>1e-5f)face(c-side*a,n+side*b,n-side*b);c=n;e=e2;}}
  else{V c=p,e=d;const int K=16;vector<V> rib{c};for(int i=0;i<K;i++){e=norm(e+V(0,-.085f-.10f*g.droop,0));V n=c+e*(s/K);rib.push_back(n);F f=(i+1.f)/K,L=s*.30f*sinf(PI*min(1.f,.18f+f*.80f))*(.85f+.3f*r.f());V sd=norm(cross(e,V(0,1,0)));for(int k=-1;k<=1;k+=2)for(int z=0;z<2;z++){V o=c+(n-c)*(z*.5f);V t=norm(sd*(F)k+e*.75f+V(0,-.35f-.3f*f,0));V w=e*(s*.016f);face(o-w,o+w,o+t*L);}c=n;}m.tube(rib,[&](F t){return s*.007f*(1.1f-t);},4,g.wood);}}
 void stem(V p,V d,F L,F rad,int lv){int K=lv==0?10:lv==1?6:4;vector<V> P{p};vector<V> D{d};F st=L/K;for(int i=0;i<K;i++){d=norm(d+V(r.f()-.5f,(r.f()-.5f)*.5f,r.f()-.5f)*(g.wander*.9f)+V(0,-g.droop*.16f*(lv>0)+.05f*(lv==0),0));p=p+d*st;P.push_back(p);D.push_back(d);}
  bool last=lv>=g.levels;if(rad>.0004f&&room>0)m.tube(P,[&](F t){return rad*(lv==0?mix(1,.45f,t)*(1+.5f*expf(-t*22)):mix(1,.35f,t));},lv==0?12:lv==1?6:3,g.wood);
  auto at=[&](F t,V&q,V&e){F z=t*K;int i=min(K-1,(int)z);q=mix(P[i],P[i+1],z-i);e=D[i+1];};
  if(!last){int n=max(2,lv==0?g.branches:(int)(g.branches*.45f));F s=lv==0?g.from:.22f;F az=r.f()*6.28f;for(int i=0;i<n&&room>0;i++){F t=s+(1-s)*(i+.5f*r.f())/n;V q,e;at(t,q,e);az+=2.39996f+.5f*(r.f()-.5f);F k=(t-s)/max(.01f,1-s);F len_=L*g.ratio*mix(1-.35f*fabsf(k-.3f),1.05f-k*.95f,g.cone)*(.75f+.5f*r.f());stem(q,turnTo(e,g.angle*PI/180*(.8f+.4f*r.f()),az),len_,rad*(lv==0?.42f:.5f)*(1-.5f*k),lv+1);}}
  if(last||lv==g.levels-1){int n=last?g.leaves:g.leaves/3;F s=g.levels==0?g.from:.12f;for(int i=0;i<n&&room>0;i++){F t=s+(1-s)*(i+r.f())/n;V q,e;at(min(t,.999f),q,e);leafAt(q,turnTo(e,g.langle*PI/180*(.55f+.9f*r.f()),i*2.39996f+r.f()*.9f));}}}
 void run(V at){stem(at,V(0,1,0),g.height,g.radius,0);}};
