// Material ids (studio/story_world/scene.py uses the same numbers) and the one ready mesh: an open book.
#pragma once
#include "core.h"
enum{HULL=1,DECK,WOODD,SPAR,SAIL,ROPE,BRASS,IRON,WHITEP,CERAM,PAPER,COVER,BARREL,PANEL,FLOOR_,CLOTH,FLAME,NAME,BALL,INK,BOATW,RIB,WALLH,GLASS,BREAD,TIN,SAND,STONE,PLASTER,LEATHER,CARPET};
inline Mesh book(){Mesh m;F w=.165f,h=.235f;m.box(V(0,.004f,0),V(w+.006f,.004f,h/2+.006f),COVER);
 for(int s=-1;s<=1;s+=2)for(int k=0;k<5;k++){F lift=.004f*k;m.grid(30,10,[&](F u,F v){F x=s>0?u:1-u;F y=.010f+lift*.9f+.020f*expf(-x*7)*(1-expf(-x*40))+.006f*sinf(x*PI)+(k==4?.012f*ss(.75f,1,x)*ss(.3f,1,v)*(s>0):0);return V(s*(x*w*(1-.006f*k)),y,(v-.5f)*-h);},[&](F u,F v,V,F&U,F&W){F x=s>0?u:1-u;U=.5f+s*x*.5f;W=v;},k==4?PAPER:CERAM);}
 m.build();return m;}
