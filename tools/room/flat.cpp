// A small path tracer for one scene: a lit room seen through an opening, at dusk.
// Triangles in a bounding volume hierarchy; every light is kept in its own layer.
//   flat W H spp x0 x1 y0 out.raw wallHeight wallColour(0-5)
//   VIEW=desk leaves out the chair and the frames, for a closer look at the desk; VIEW=shelf is a ledge on the green wall
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <vector>
#include <string>
#include <thread>
#include <atomic>
#include <algorithm>
#include <functional>
using namespace std; typedef float F; const F PI=3.14159265f;
struct V{F x,y,z; V(F a=0,F b=0,F c=0):x(a),y(b),z(c){} F operator[](int i)const{return (&x)[i];}};
inline V operator+(V a,V b){return V(a.x+b.x,a.y+b.y,a.z+b.z);} inline V operator-(V a,V b){return V(a.x-b.x,a.y-b.y,a.z-b.z);}
inline V operator*(V a,F s){return V(a.x*s,a.y*s,a.z*s);} inline V operator*(V a,V b){return V(a.x*b.x,a.y*b.y,a.z*b.z);}
inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} inline V cross(V a,V b){return V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
inline V norm(V a){return a*(1/sqrtf(dot(a,a)+1e-20f));}
inline V vmin(V a,V b){return V(min(a.x,b.x),min(a.y,b.y),min(a.z,b.z));} inline V vmax(V a,V b){return V(max(a.x,b.x),max(a.y,b.y),max(a.z,b.z));}
struct R{uint64_t s; F operator()(){s^=s<<13;s^=s>>7;s^=s<<17;return (s>>40)*(1.f/16777216.f);}};
F h3(int x,int y,int z){uint32_t h=x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;return ((h^(h>>16))&0xffffff)/16777215.f;}
F noise(V p){int X=floorf(p.x),Y=floorf(p.y),Z=floorf(p.z);F a=p.x-X,b=p.y-Y,c=p.z-Z;a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c);
 auto l=[](F u,F v,F t){return u+(v-u)*t;};return l(l(l(h3(X,Y,Z),h3(X+1,Y,Z),a),l(h3(X,Y+1,Z),h3(X+1,Y+1,Z),a),b),l(l(h3(X,Y,Z+1),h3(X+1,Y,Z+1),a),l(h3(X,Y+1,Z+1),h3(X+1,Y+1,Z+1),a),b),c);}

// ---------- materials: colour, strength and roughness of a clear coat, how much light passes through
struct M{V a;F coat,rough,thru;};
enum{WALL,SKIRT,PLASTER,CEIL,FLOOR,FRAME,WOOD,CLOTH,RUG,LEAF,POT,BLACK,VINYL,PAPER,BRASS,CUSHION,WHITE,GLAZE,TWIG,SCREEN,ALU,DARK,LED,FELT,BULB,CONE,SAGE,S0};
M mat[]={{V(),0,0,0},{V(),0,0,0},{V(.80,.62,.50),0,0,0},{V(.78,.72,.66),0,0,0},{V(.36,.215,.125),.9,.19,0},{V(.15,.085,.05),.8,.25,0},{V(.36,.185,.095),.8,.22,0},
 {V(.76,.10,.065),0,0,.42},{V(.5,.1,.08),0,0,0},{V(.075,.17,.075),.9,.28,.12},{V(.72,.46,.33),0,0,0},{V(.025,.024,.026),.7,.2,0},{V(.02,.02,.022),1,.16,0},{V(.86,.84,.80),0,0,0},
 {V(.62,.40,.16),1,.2,0},{V(.60,.36,.08),0,0,0},{V(.82,.80,.77),.5,.3,0},{V(.13,.25,.25),1,.12,0},{V(.20,.12,.07),0,0,0},{V(.01,.01,.012),1,.06,0},{V(.50,.50,.50),1,.22,0},{V(.035,.036,.04),.8,.3,0},{V(.02,.02,.02),0,0,0},{V(.12,.125,.13),0,0,0},{V(.9,.9,.9),0,0,0},{V(.055,.055,.06),.5,.35,0},{V(.80,.77,.70),.7,.3,0},
 {V(.80,.74,.64),0,0,0},{V(.62,.09,.06),0,0,0},{V(.08,.17,.30),0,0,0},{V(.82,.52,.14),0,0,0},{V(.09,.09,.10),0,0,0},{V(.76,.42,.38),0,0,0},{V(.12,.32,.27),0,0,0},{V(.56,.62,.66),0,0,0},{V(.42,.25,.14),0,0,0},{V(.85,.82,.78),0,0,0}};

// ---------- geometry
struct T{V p,e,f,n0,n1,n2;int m;}; vector<T> tr;
void tri(V a,V b,V c,int m,V na,V nb,V nc){tr.push_back({a,b-a,c-a,na,nb,nc,m});}
void tri(V a,V b,V c,int m){V n=norm(cross(b-a,c-a));tri(a,b,c,m,n,n,n);}
void quad(V a,V b,V c,V d,int m){tri(a,b,c,m);tri(a,c,d,m);}
void box(F x0,F x1,F y0,F y1,F z0,F z1,int m){V p[8];for(int i=0;i<8;i++)p[i]=V(i&1?x1:x0,i&2?y1:y0,i&4?z1:z0);int f[6][4]={{0,2,3,1},{4,5,7,6},{0,1,5,4},{2,6,7,3},{0,4,6,2},{1,3,7,5}};for(auto&q:f)quad(p[q[0]],p[q[1]],p[q[2]],p[q[3]],m);}
// a box with its edges rounded over, so they catch the light
void soft(F x0,F x1,F y0,F y1,F z0,F z1,F r,int m,function<V(V)> X=nullptr){
 V c((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),h((x1-x0)/2,(y1-y0)/2,(z1-z0)/2);r=min(r,min(h.x,min(h.y,h.z))*.98f);const int K=3;auto g=[&](F t,F H){return t;};(void)g;
 vector<F> u;for(int i=0;i<=K;i++)u.push_back(-1+i/(F)K*1.f);vector<F> s;for(int i=0;i<=K;i++)s.push_back(tanf((i/(F)K-1)*PI/4));int n=2*(K+1);
 for(int ax=0;ax<3;ax++)for(int sg=-1;sg<2;sg+=2){int b=(ax+1)%3,d=(ax+2)%3;vector<V> P(n*n),N(n*n);for(int i=0;i<n;i++)for(int j=0;j<n;j++){auto f=[&](int i,F&off,F&dir){if(i<=K){off=-1;dir=s[i];}else{off=1;dir=-s[2*K+1-i];}};F oi,di,oj,dj;f(i,oi,di);f(j,oj,dj);F q[3];q[ax]=sg;q[b]=di;q[d]=dj;V nn=norm(V(q[0],q[1],q[2]));F o[3];o[ax]=sg;o[b]=oi;o[d]=oj;V co(o[0]*(h.x-r),o[1]*(h.y-r),o[2]*(h.z-r));P[i*n+j]=c+co+nn*r;N[i*n+j]=nn;}
  for(int i=0;i+1<n;i++)for(int j=0;j+1<n;j++){int A=i*n+j,B=A+n,C=B+1,D=A+1;V p0=P[A],p1=P[B],p2=P[C],p3=P[D],q0=N[A],q1=N[B],q2=N[C],q3=N[D];if(X){V o=X(V());auto W=[&](V&n){n=X(n)-o;};p0=X(p0);p1=X(p1);p2=X(p2);p3=X(p3);W(q0);W(q1);W(q2);W(q3);}if(dot(p1-p0,p1-p0)>1e-12f&&dot(p2-p1,p2-p1)>1e-12f){tri(p0,p1,p2,m,q0,q1,q2);tri(p0,p2,p3,m,q0,q2,q3);}else{tri(p0,p1,p2,m,q0,q1,q2);tri(p0,p2,p3,m,q0,q2,q3);}}}}
// turned shapes: a profile of radius and height spun round an axis
void lathe(vector<V> pr,V c,int seg,int m,function<V(V)> X=nullptr){int n=pr.size();vector<V> nn(n);for(int i=0;i<n;i++){V a=pr[max(0,i-1)],b=pr[min(n-1,i+1)];nn[i]=norm(V(b.y-a.y,-(b.x-a.x),0));}
 auto P=[&](int i,int k){F a=2*PI*k/seg;V p(pr[i].x*cosf(a),pr[i].y,pr[i].x*sinf(a));return X?X(p):c+p;};auto N=[&](int i,int k){F a=2*PI*k/seg;V p(nn[i].x*cosf(a),nn[i].y,nn[i].x*sinf(a));return X?X(p)-X(V()):p;};
 for(int i=0;i+1<n;i++)for(int k=0;k<seg;k++){tri(P(i,k),P(i+1,k),P(i+1,k+1),m,N(i,k),N(i+1,k),N(i+1,k+1));tri(P(i,k),P(i+1,k+1),P(i,k+1),m,N(i,k),N(i+1,k+1),N(i,k+1));}}
void tube(V a,V b,F r0,F r1,int m,int seg=10){V d=norm(b-a),u=norm(fabsf(d.y)<.9f?cross(d,V(0,1,0)):cross(d,V(1,0,0))),w=cross(d,u);for(int k=0;k<seg;k++){F s=2*PI*k/seg,t=2*PI*(k+1)/seg;V n=u*cosf(s)+w*sinf(s),q=u*cosf(t)+w*sinf(t);tri(a+n*r0,b+n*r1,b+q*r1,m,n,n,q);tri(a+n*r0,b+q*r1,a+q*r0,m,n,q,q);}}
void grid(int U,int W,function<V(F,F)> f,int m){vector<V> P((U+1)*(W+1)),N(P.size());F e=.0015f;for(int i=0;i<=U;i++)for(int j=0;j<=W;j++){F u=i/(F)U,v=j/(F)W;P[i*(W+1)+j]=f(u,v);F u0=max(0.f,u-e),u1=min(1.f,u+e),v0=max(0.f,v-e),v1=min(1.f,v+e);N[i*(W+1)+j]=norm(cross(f(u1,v)-f(u0,v),f(u,v1)-f(u,v0)));}
 for(int i=0;i<U;i++)for(int j=0;j<W;j++){int a=i*(W+1)+j,b=a+W+1;tri(P[a],P[b],P[b+1],m,N[a],N[b],N[b+1]);tri(P[a],P[b+1],P[a+1],m,N[a],N[b+1],N[a+1]);}}

struct Nd{V a,b;int l,n;}; vector<Nd> nd;
void build(){int N=tr.size();vector<V> c(N),lo(N),hi(N);vector<int> id(N);for(int i=0;i<N;i++){V a=tr[i].p,b=a+tr[i].e,d=a+tr[i].f;lo[i]=vmin(a,vmin(b,d));hi[i]=vmax(a,vmax(b,d));c[i]=(lo[i]+hi[i])*.5f;id[i]=i;}
 nd.reserve(2*N);nd.push_back({});function<void(int,int,int)> go=[&](int k,int s,int e){V a(1e9,1e9,1e9),b=a*-1,ca=a,cb=b;for(int i=s;i<e;i++){a=vmin(a,lo[id[i]]);b=vmax(b,hi[id[i]]);ca=vmin(ca,c[id[i]]);cb=vmax(cb,c[id[i]]);}nd[k].a=a;nd[k].b=b;nd[k].l=s;nd[k].n=e-s;if(e-s<=3)return;
  auto ar=[](V a,V b){V d=b-a;return d.x*d.y+d.y*d.z+d.z*d.x;};F best=ar(a,b)*(e-s);int bx=-1,bs=0;const int B=16;for(int x=0;x<3;x++){F w=cb[x]-ca[x];if(w<1e-7f)continue;V la[B],lb[B];int n[B]={0};for(int i=0;i<B;i++){la[i]=V(1e9,1e9,1e9);lb[i]=la[i]*-1;}for(int i=s;i<e;i++){int q=min(B-1,int((c[id[i]][x]-ca[x])/w*B));la[q]=vmin(la[q],lo[id[i]]);lb[q]=vmax(lb[q],hi[id[i]]);n[q]++;}
   F rc[B];V ra(1e9,1e9,1e9),rb=ra*-1;int rn=0;for(int i=B-1;i>0;i--){ra=vmin(ra,la[i]);rb=vmax(rb,lb[i]);rn+=n[i];rc[i]=rn?ar(ra,rb)*rn:0;}V qa(1e9,1e9,1e9),qb=qa*-1;int qn=0;for(int i=0;i<B-1;i++){qa=vmin(qa,la[i]);qb=vmax(qb,lb[i]);qn+=n[i];if(!qn||qn==e-s)continue;F cs=ar(qa,qb)*qn+rc[i+1]+ar(a,b)*.6f;if(cs<best){best=cs;bx=x;bs=i;}}}
  if(bx<0)return;F w=cb[bx]-ca[bx];int m=partition(id.begin()+s,id.begin()+e,[&](int i){return min(B-1,int((c[i][bx]-ca[bx])/w*B))<=bs;})-id.begin();if(m==s||m==e)return;int l=nd.size();nd[k].l=l;nd[k].n=0;nd.push_back({});nd.push_back({});go(l,s,m);go(l+1,m,e);};go(0,0,N);vector<T> t(N);for(int i=0;i<N;i++)t[i]=tr[id[i]];tr.swap(t);}
struct H{F t=1e9,u=0,v=0;int k=-1,l=-1;};
bool cast(V o,V d,H&h,bool any){V q(1/d.x,1/d.y,1/d.z);int st[64],sp=0;st[sp++]=0;while(sp){Nd&n=nd[st[--sp]];F a=1e-4f,b=h.t;for(int i=0;i<3;i++){F u=(n.a[i]-o[i])*q[i],w=(n.b[i]-o[i])*q[i];if(u>w)swap(u,w);a=max(a,u);b=min(b,w);}if(!(a<=b*1.00001f))continue;
  if(n.n){for(int i=n.l;i<n.l+n.n;i++){T&t=tr[i];V p=cross(d,t.f);F D=dot(t.e,p);if(fabsf(D)<1e-14f)continue;F I=1/D;V s=o-t.p;F u=dot(s,p)*I;if(u<0||u>1)continue;V r=cross(s,t.e);F v=dot(d,r)*I;if(v<0||u+v>1)continue;F z=dot(t.f,r)*I;if(z>1e-4f&&z<h.t){if(any)return true;h.t=z;h.u=u;h.v=v;h.k=i;}}}
  else{int l=n.l;F ka=dot(nd[l].a+nd[l].b,d),kb=dot(nd[l+1].a+nd[l+1].b,d);if(ka<kb){st[sp++]=l+1;st[sp++]=l;}else{st[sp++]=l;st[sp++]=l+1;}}}return h.k>=0;}

// ---------- lights: rectangles of sky, and the globe lamp
struct L{V o,u,v,e,n;F area;int g;}; vector<L> li; V gloC; const F gloR=.115f; V gloE(1,.60,.31);
void sky(V o,V u,V v,V e,V face,int g=0){V c=cross(u,v);F A=sqrtf(dot(c,c));c=c*(1/A);if(dot(c,face)<0)c=c*-1;li.push_back({o,u,v,e,c,A,g});}
V cosdir(V n,R&r){F a=2*PI*r(),b=r(),s=sqrtf(b);V u=norm(fabsf(n.x)>.5f?cross(V(0,1,0),n):cross(V(1,0,0),n)),w=cross(n,u);return norm(u*(s*cosf(a))+w*(s*sinf(a))+n*sqrtf(max(0.f,1-b)));}
inline void G1(F*g,V a,V n,F t){g[0]+=a.x;g[1]+=a.y;g[2]+=a.z;g[3]+=n.x;g[4]+=n.y;g[5]+=n.z;g[6]+=t;}

void trace(V o,V d,R&r,V*out,F*gd){V th(1,1,1);bool spec=true,first=true;int off=0;
 for(int dep=0;dep<10;dep++){H h;cast(o,d,h,false);
  if(spec){ // sky and lamps seen directly or in a reflection
   for(size_t i=0;i<li.size();i++){auto&l=li[i];if(!dep&&l.g)continue;F k=dot(d,l.n);if(k>-1e-6f)continue;F s=dot(l.o-o,l.n)/k;if(s<1e-4f||s>=h.t)continue;V p=o+d*s-l.o;F a=dot(p,l.u)/dot(l.u,l.u),b=dot(p,l.v)/dot(l.v,l.v);if(a<0||a>1||b<0||b>1)continue;h.t=s;h.k=-1;h.l=i;}
  }
  if(!dep){V c=o-gloC;F b=dot(c,d),D=b*b-dot(c,c)+gloR*gloR;if(D>0){F s=-b-sqrtf(D);if(s>0&&s<h.t){V q=norm(o+d*s-gloC);F m=max(0.f,-dot(q,d));G1(gd,V(1,1,1),q,s);out[2]=out[2]+V(1.9f,1.22f,.66f)*(.45f+.75f*m);out[0]=out[0]+V(.05,.06,.055)*(.5f+.5f*m)*(1-.4f*q.x);return;}}}
  if(h.l>=0){if(first){gd[0]++;gd[1]++;gd[2]++;gd[6]+=h.t;}if(spec&&li[h.l].g==0)out[off]=out[off]+li[h.l].e*th;return;}
  if(h.k<0)return;
  T&t=tr[h.k];V p=o+d*h.t,ng=norm(cross(t.e,t.f)),n=norm(t.n0*(1-h.u-h.v)+t.n1*h.u+t.n2*h.v);if(dot(ng,d)>0)ng=ng*-1;if(dot(n,ng)<0)n=n*-1;if(dot(n,d)>-.01f)n=norm(n-d*(dot(n,d)+.02f));
  if(t.m==BULB){if(first){G1(gd,V(1,1,1),n,h.t);first=false;}if(spec)out[off+1]=out[off+1]+th*V(2.4f,1.6f,.9f);return;}if(t.m==LED){if(first){G1(gd,V(1,1,1),n,h.t);first=false;}if(spec)out[off]=out[off]+th*V(.75,.95,1.1)*.9f;return;}
  M m=mat[t.m];V a=m.a;F rough=m.rough;
  switch(t.m){
   case FLOOR:{ // herringbone: blocks of 7.5 x 45 cm laid at 45 degrees
    const F w=.075f;const int n6=6;F c45=.70710678f,u=(p.x+p.z)*c45/w+400,q=(p.z-p.x)*c45/w+400;int i=floorf(u),j=floorf(q);int k=((i-j)%(2*n6)+2*n6)%(2*n6);F al,ac;int id,jd;bool hz=k<n6;
    if(hz){al=u-(i-k);ac=q-j;id=i-k;jd=j;}else{int tt=2*n6-1-k;al=q-(j-tt);ac=u-i;id=i;jd=j-tt+5000;}
    F tone=.74f+.52f*h3(id,jd,11),warm=h3(id,jd,23)-.5f;F gr=noise(V(ac*6.5f+2.2f*noise(V(ac*1.2f,al*.35f+id,jd)),al*.30f+id*3.1f,jd*1.7f))*.6f+noise(V(ac*19,al*.9f+id*5,jd))*.4f;
    a=a*(tone*(.74f+.52f*gr));a.x*=1+.10f*warm;a.z*=1-.16f*warm;F ed=min(min(ac,1-ac),min(al,n6-al))*w;if(ed<.0011f)a=a*.22f;
    F t1=(h3(id,jd,5)-.5f)*.012f,t2=(h3(id,jd,6)-.5f)*.012f;n=norm(n+V(t1+(noise(V(p.x*9,1,p.z*9))-.5f)*.006f,0,t2+(noise(V(p.x*9,5,p.z*9))-.5f)*.006f));rough+=.05f*gr+(hz?.0f:.02f);break;}
   case WALL:case SKIRT:case PLASTER:case CEIL:{auto f=[&](V q){return .0075f*noise(q*2.1f)+.0016f*noise(V(q.x*9+3*noise(q*3),q.y*6,q.z*9))+.0007f*noise(q*41);};F e=.004f,f0=f(p);V g((f(p+V(e,0,0))-f0)/e,(f(p+V(0,e,0))-f0)/e,(f(p+V(0,0,e))-f0)/e);g=g-ng*dot(g,ng);n=norm(n-g);a=a*(.95f+.10f*noise(p*1.7f+V(5,5,5)));break;}
   case WOOD:case FRAME:{F lng=t.m==FRAME?p.y:p.x;F w=t.m==FRAME?p.x+p.z:p.y+p.z;F gr=noise(V(w*70+2.5f*noise(V(lng*2,w*9,2)),lng*3,4))*.65f+noise(V(w*300,lng*12,8))*.35f;a=a*(.66f+.68f*gr);break;}
   case CLOTH:{a=a*(.95f+.05f*sinf(p.x*1700)*sinf(p.y*1700));break;}
   case RUG:{F x=(p.x-.12f)/1.36f,z=(p.z-1.47f)/.75f;F b=max(fabsf(x),fabsf(z));V c(.52,.085,.06);F ex=(1-fabsf(x))*1.36f,ez=(1-fabsf(z))*.75f,ed=min(ex,ez);if(ed>.055f&&ed<.085f)c=V(.72,.60,.46);else if(ed>.10f&&ed<.112f)c=V(.10,.14,.20);else if(ed>.17f&&ed<.18f)c=V(.72,.60,.46);(void)b;a=c*(.75f+.5f*noise(V(p.x*160,0,p.z*160)))*(.9f+.2f*noise(V(p.x*5,1,p.z*40)));break;}
   case VINYL:{n=norm(n+V(0,0,0));break;}
   case LEAF:{a=a*(.8f+.5f*noise(p*14));break;}
  }
  V oo=p+ng*3e-4f;bool sp=false;
  if(m.coat>0){F c=max(0.f,-dot(n,d)),fr=m.coat*(.045f+.955f*powf(1-c,5)),ps=fr;if(first){ps=.5f;}sp=r()<ps;if(first)th=th*(sp?fr/ps:(1-fr)/(1-ps));
   if(sp){if(first){G1(gd,a,n,h.t);first=false;off=3;}V q=d-n*(2*dot(d,n));V w=cosdir(n,r);
    {F sg=rough*.85f+.015f;V c=gloC+norm(V(r()-.5f,r()-.5f,r()-.5f))*(gloR*.8f*sqrtf(r()))-p;F D=dot(c,c),z=sqrtf(D);V l=c*(1/z);F cd=dot(l,q);if(cd>.2f&&dot(l,ng)>0&&dot(l,n)>0){F th2=2*(1-cd),e=expf(-th2/(2*sg*sg))/(2*PI*sg*sg),om=PI*gloR*gloR/D;if(e*om>1e-4f){H sh;sh.t=z-gloR*1.02f;if(sh.t<=0||!cast(oo,l,sh,true))out[off+2]=out[off+2]+th*gloE*min(e*om,1.f);}}}
    q=norm(q+(w-n*dot(w,n))*rough*1.6f);if(dot(q,ng)<=.001f)return;o=oo;d=q;spec=true;continue;}}
  if(first){G1(gd,a,n,h.t);first=false;}
  F Tt=m.thru;spec=false;
  auto nee=[&](V w,F s,V e,F W,int g){F cs=dot(w,n),k=1;bool back=dot(w,ng)<0;if(Tt>0){k=back?Tt:1-Tt;cs=fabsf(cs);}else if(cs<=0||back)return;H sh;sh.t=s-1e-3f;if(cast(back?p-ng*3e-4f:oo,w,sh,true))return;F q=k*cs*W/PI;out[off+g]=out[off+g]+th*a*e*min(q,dep?4.f:1e9f);};
  for(auto&l:li){V q=l.o+l.u*r()+l.v*r(),w=q-p;F D=dot(w,w),s=sqrtf(D);w=w*(1/s);F cl=-dot(w,l.n);if(cl>0)nee(w,s,l.e,cl*l.area/D,l.g);}
  {F r1=r(),r2=r();V c=gloC-p;F D=dot(c,c),s=sqrtf(D);if(s>gloR*1.01f){F cm=sqrtf(max(0.f,1-gloR*gloR/D)),ct=1-r1*(1-cm),st=sqrtf(max(0.f,1-ct*ct)),f=2*PI*r2;V z=c*(1/s),u=norm(fabsf(z.x)>.5f?cross(V(0,1,0),z):cross(V(1,0,0),z)),v=cross(z,u);V w=norm(u*(st*cosf(f))+v*(st*sinf(f))+z*ct);nee(w,s-gloR,gloE,2*PI*(1-cm),2);}}
  th=th*a;if(dep>2){F q=min(.95f,max(th.x,max(th.y,th.z)));if(r()>q)return;th=th*(1/q);}
  if(Tt>0&&r()<Tt){d=cosdir(n*-1,r);if(dot(d,ng)>=0)return;o=p-ng*3e-4f;}else{d=cosdir(n,r);if(dot(d,ng)<=0)return;o=oo;}}}

void opening(F x0,F x1,F H,F z0,F z1,F d0,F d1,F s,F h,int front,int back,F t,F o){F m=(z0+z1)/2;for(int k=0;k<2;k++){F a=k?m:z0,b=k?z1:m;int c=k?back:front;box(x0,d0,0,H,a,b,c);box(d1,x1,0,H,a,b,c);box(d0,d1,h,H,a,b,c);if(s>0)box(d0,d1,0,s,a,b,c);}
 soft(d0-t,d0+.012f,s,h+t,z0-o,z1+o,.006f,FRAME);soft(d1-.012f,d1+t,s,h+t,z0-o,z1+o,.006f,FRAME);soft(d0+.004f,d1-.004f,h-.012f,h+t,z0-o+.001f,z1+o-.001f,.006f,FRAME);}

int main(int c,char**v){int W=atoi(v[1]),Hh=atoi(v[2]),N=atoi(v[3]);F x0=atof(v[4]),x1=atof(v[5]),y0=atof(v[6]);const char*fn=v[7];F HT=atof(v[8]);int wc=atoi(v[9]);F y1=y0+(x1-x0)*Hh/W;
 V cols[]={V(.105,.160,.088),V(.200,.062,.048),V(.43,.235,.180),V(.150,.128,.112),V(.33,.205,.055),V(.150,.062,.082),V(.092,.215,.200)};V skies[]={V(.74,.75,.80),V(.80,.72,.80),V(.82,.72,.80),V(.78,.74,.82),V(.80,.75,.76),V(.78,.72,.86),V(.62,.74,.92)};
 mat[WALL].a=cols[wc];mat[SKIRT].a=cols[wc]*.86f;
 string view=getenv("VIEW")?getenv("VIEW"):"";const bool desk=view=="desk",shelf=view=="shelf";
 if(shelf){ // a ledge, lit from above; the covers are laid in on the page
  box(-6,6,-3,6,0,.2,WALL);const F a=-.70,b=.70,y=1;soft(a,b,y-.024f,y,-.115f,.0,.0035f,WOOD);soft(a,b,y-.024f,y+.010f,-.121f,-.107f,.003f,WOOD);gloC=V(0,-90,0);gloE=V();build();
  sky(V(-1.0,2.02,-.62),V(2.0,0,0),V(0,.06,.10),V(1,.80,.58)*15.f,V(0,-1,.5),1);sky(V(-7,-.5,-5),V(0,4,0),V(0,0,3.4),skies[wc]*7.f,V(1,0,0));sky(V(-2,-2,-5.5),V(4,0,0),V(0,2,0),V(.5,.62,.6)*.35f,V(0,.3,1));
 }else{
 // the room you are standing in
 box(-9,5,-.1,0,-8,9,FLOOR);box(-7.2,3.2,HT,HT+.1,-8,0,CEIL);box(3,3.2,0,HT,-8,0,WALL);box(-7.2,3.2,0,HT,-8.2,-8,WALL);box(-7.2,-7,0,.5,-8,0,WALL);box(-7.2,-7,0,HT,-8,-4.6,WALL);box(-7.2,-7,0,HT,-1.5,0,WALL);box(-7.2,-7,2.9,HT,-4.6,-1.5,WALL);
 const F D0=-1.55,D1=1.35,DH=2.42;opening(-7.2,3.2,HT,0,.20,D0,D1,0,DH,WALL,PLASTER,.06f,.018f);
 soft(-7.2,D0-.062f,0,.14,-.018,.01,.005f,SKIRT);soft(D1+.062f,3.2,0,.14,-.018,.01,.005f,SKIRT);
 // the lit room
 const F Z=3.02,CH=2.9;box(-3,-2.9,0,CH,.2,Z,PLASTER);box(2.9,3,0,CH,.2,Z,PLASTER);box(-3,3,CH,CH+.1,.2,Z,CEIL);opening(-3,3,CH,Z,Z+.2,1.78,2.46,.92,2.12,PLASTER,PLASTER,.05f,.02f);
 soft(1.72,2.52,.885,.925,Z-.055,Z+.1,.006f,FRAME);soft(2.105,2.135,.92,2.12,Z+.09,Z+.12,.004f,FRAME);soft(1.78,2.46,1.66,1.685,Z+.09,Z+.12,.004f,FRAME);
 soft(-2.9,2.9,0,.11,Z-.016,Z+.01,.005f,PLASTER);
 // rug
 soft(-1.24,1.48,.0,.012,.72,2.22,.005f,RUG);
 // bookcase
 {F X0=-2.50,X1=-1.90,A=Z-.30,B=Z-.01,top=1.98;soft(X0,X0+.026,0,top,A,B,.004f,WOOD);soft(X1-.026,X1,0,top,A,B,.004f,WOOD);box(X0+.01,X1-.01,.05,top,B-.012,B,WOOD);F ys[]={.07,.45,.79,1.11,1.41,1.70};R r{77123456789ull};for(int i=0;i<40;i++)r();
  for(int s=0;s<6;s++){soft(X0+.02,X1-.02,ys[s]-.026,ys[s],A+.004f,B,.003f,WOOD);F room=(s<5?ys[s+1]-.026f:top-.03f)-ys[s],x=X0+.032f,stop=X1-.034f-(s==3?.27f:s==1?.10f:s==5?.60f:.0f);F lean=0;
   while(x<stop){bool rec=s==0;F w=rec?.0045f+.004f*r():.012f+.030f*r()*r()+.006f,hh=rec?.314f:min(room-.035f,.165f+.115f*r());if(x+w>X1-.03f)break;int m=S0+int(r()*r()*9.99f);if(r()<.45f)m=S0+int(r()*10);F dz=.018f+.05f*r();soft(x,x+w,ys[s],ys[s]+hh,A+dz,B-.03f,rec?.001f:.0025f,m);x+=w+.0012f;}(void)lean;}
  soft(X0+.08f,X1-.08f,1.70,1.742,A+.03f,B-.03f,.003f,DARK);soft(X0+.08f,X1-.08f,1.745,1.787,A+.03f,B-.03f,.003f,DARK);for(int i=0;i<9;i++)box(X0+.12f+i*.018f,X0+.125f+i*.018f,1.718+.045f*(i%2),1.723+.045f*(i%2),A+.0285f,A+.031f,LED);
  soft(X1-.30,X1-.10,1.11,1.14,A+.04,B-.04,.003f,S0+6);soft(X1-.28,X1-.11,1.14,1.165,A+.05,B-.05,.003f,S0+3);lathe({V(0,0),V(.035,0),V(.052,.03),V(.056,.07),V(.04,.11),V(.022,.135),V(.028,.15),V(.022,.148),V(.016,.13)},V(X1-.2,1.165,Z-.15),40,GLAZE);
  lathe({V(0,0),V(.05,0),V(.075,.045),V(.083,.09),V(.078,.09),V(.07,.05),V(0,.02)},V(X1-.2,1.98,Z-.15),40,POT);soft(X0,X1,top-.026,top,A,B,.004f,WOOD);}
 // low cabinet: amplifier behind an open front, records, and the turntable lying flat on top
 {const F a=-1.80,b=-.90,h=.56,zf=Z-.46,zb=Z-.03;soft(a,b,h-.028f,h,zf,zb,.005f,WOOD);soft(a,b,.10,.128,zf,zb,.005f,WOOD);soft(a,a+.026f,.10,h,zf,zb,.005f,WOOD);soft(b-.026f,b,.10,h,zf,zb,.005f,WOOD);box(a+.02f,b-.02f,.12,h-.02f,zb-.015f,zb,WOOD);soft(-1.325,-1.30,.12,h-.02f,zf+.01f,zb,.004f,WOOD);for(int i=0;i<4;i++){F x=i&1?b-.07f:a+.07f,z=i&2?zb-.05f:zf+.06f;tube(V(x,.10,z),V(x,0,z),.016,.012,BLACK,14);}
  // amplifier
  soft(-1.765,-1.335,.132,.290,zf+.03f,zb-.06f,.004f,WOOD);soft(-1.757,-1.343,.140,.282,zf+.018f,zf+.035f,.003f,ALU);for(int i=0;i<2;i++)box(-1.740f+i*.135f,-1.618f+i*.135f,.185,.262,zf+.0165f,zf+.019f,SAGE);
  for(int i=0;i<2;i++)lathe({V(0,-.024),V(.017,-.023),V(.019,-.019),V(.0195,0)},V(),28,ALU,[=](V p){return V(-1.432f+i*.052f+p.x,.222f+p.z,zf+.018f+p.y);});for(int i=0;i<6;i++)lathe({V(0,-.010),V(.006,-.009),V(.0065,0)},V(),16,ALU,[=](V p){return V(-1.73f+i*.05f+p.x,.162f+p.z,zf+.018f+p.y);});
  for(int i=0;i<2;i++){soft(-1.75f+i*.22f,-1.56f+i*.22f,.30,.318,zf+.06f,zb-.08f,.002f,S0+(i?4:2));}
  // records
  {R r{31337ull};for(int i=0;i<30;i++)r();F x=-1.292;while(x<-.955){F w=.0038f+.0035f*r();soft(x,x+w,.129,.129f+.313f,zf+.03f+.03f*r(),zb-.05f,.001f,S0+int(r()*9.99f));x+=w+.0009f;}}
  // turntable
  F tx=-1.165,tz=Z-.245;soft(tx-.222f,tx+.222f,h+.020f,h+.085f,tz-.175f,tz+.175f,.007f,WOOD);for(int i=0;i<4;i++)lathe({V(0,0),V(.022,0),V(.024,.006),V(.02,.022)},V(tx+(i&1?.17f:-.17f),h,tz+(i&2?.12f:-.12f)),24,BLACK);lathe({V(.152,0),V(.152,.020),V(.1495,.0225),V(0,.0225)},V(tx-.035f,h+.087f,tz),96,ALU);lathe({V(.151,0),V(.151,.003),V(0,.003)},V(tx-.035f,h+.1098f,tz),96,VINYL);lathe({V(.050,0),V(.050,.0006),V(0,.0006)},V(tx-.035f,h+.1129f,tz),48,S0+1);tube(V(tx+.165f,h+.085f,tz+.10f),V(tx+.165f,h+.135f,tz+.10f),.020,.018,ALU,24);tube(V(tx+.165f,h+.132f,tz+.15f),V(tx+.155f,h+.126f,tz-.09f),.0045,.004,ALU,12);tube(V(tx+.155f,h+.126f,tz-.09f),V(tx+.085f,h+.118f,tz-.105f),.004,.006,ALU,12);
  // globe lamp
  F gx=-1.625;lathe({V(0,0),V(.062,0),V(.066,.006),V(.060,.018),V(.020,.026),V(.012,.04),V(.012,.085),V(.036,.10),V(.040,.108),V(.034,.11)},V(gx,h,Z-.27),48,BRASS);gloC=V(gx,h+.103f+gloR*.96f,Z-.27);
  // a ledge for the record of the week
  soft(-1.345,-.985,1.075,1.092,Z-.055,Z,.003f,WOOD);soft(-1.345,-.985,1.092,1.104,Z-.055,Z-.048,.002f,WOOD);soft(-1.3225,-1.0075,1.093,1.408,Z-.032,Z-.028,.001f,WHITE);}
 // desk
 const F sx0=-.82,sx1=1.56,st=.735,sz0=Z-.72,sz1=Z-.02;soft(sx0,sx1,st-.034,st,sz0,sz1,.006f,WOOD);soft(sx0+.07f,sx1-.07f,st-.09f,st-.034f,sz0+.07f,sz1-.05f,.004f,WOOD);
 for(int i=0;i<4;i++){F x=i&1?sx1-.085f:sx0+.085f,z=i&2?sz1-.08f:sz0+.085f;tube(V(x,st-.034f,z),V(x+(i&1?.045f:-.045f),0,z+(i&2?.01f:-.035f)),.024,.013,WOOD,16);}
 soft(sx0+.10f,sx0+.54f,.30f,st-.036f,sz0+.05f,sz1-.06f,.006f,WOOD);for(int i=0;i<2;i++){F y=.318f+i*.196f;soft(sx0+.112f,sx0+.528f,y,y+.184f,sz0+.038f,sz0+.06f,.004f,WOOD);lathe({V(0,-.012),V(.010,-.010),V(.011,0),V(.006,.006),V(.006,.016)},V(),20,BRASS,[=](V p){return V(sx0+.32f+p.x,y+.095f+p.z,sz0+.030f+p.y);});}
 // two monitors
 const F mw=.300f,mh=.172f,my=st+.130f+mh,mz=Z-.36f,m1=.365f,m2=.983f;for(F mx:{m1,m2}){soft(mx-mw-.006f,mx+mw+.006f,my-mh-.011f,my+mh+.006f,mz,mz+.026f,.004f,DARK);soft(mx-.08f,mx+.08f,my-.07f,my+.07f,mz+.025f,mz+.05f,.006f,DARK);box(mx-.022f,mx+.022f,st+.006f,my,mz+.045f,mz+.06f,DARK);soft(mx-.11f,mx+.11f,st,st+.009f,mz-.05f,mz+.12f,.004f,DARK);}
 // keyboard, mouse, mug
 const F kx=.40f;soft(kx-.185f,kx+.185f,st,st+.016f,sz0+.085f,sz0+.215f,.004f,DARK);for(int r0=0;r0<5;r0++)for(int k=0;k<14;k++){F x=kx-.178f+k*.0255f,z=sz0+.094f+r0*.0235f;if(r0==0&&k>3&&k<10){if(k==4)soft(x,x+.0255f*6-.004f,st+.014f,st+.024f,z,z+.0195f,.002f,SAGE);continue;}soft(x,x+.0215f,st+.014f,st+.024f,z,z+.0195f,.002f,(r0==4&&k==0)?S0+1:((k>11||k==0)?S0+6:SAGE));}
 soft(kx+.25f,kx+.31f,st,st+.030f,sz0+.10f,sz0+.205f,.015f,DARK);lathe({V(0,0),V(.036,0),V(.040,.006),V(.041,.088),V(.038,.09),V(.036,.084),V(.034,.02),V(0,.015)},V(kx+.46f,st,sz0+.20f),40,S0+1);
 // bookshelf speakers
 for(F sx:{-.055f,1.395f}){F w=.088f,h=.295f,z0=Z-.40f,y=st+.012f;soft(sx-w+.01f,sx+w-.01f,st,y+.002f,z0+.02f,z0+.20f,.003f,BLACK);soft(sx-w,sx+w,y,y+h,z0,z0+.235f,.005f,WOOD);soft(sx-w+.006f,sx+w-.006f,y+.006f,y+h-.006f,z0-.006f,z0+.01f,.004f,CONE);
  auto F0=[=](F yy){return [=](V p){return V(sx+p.x,yy+p.z,z0-.006f+p.y);};};lathe({V(.074,.0),V(.074,-.006),V(.070,-.008),V(.066,-.006),V(.063,-.001)},V(),56,ALU,F0(y+.098f));lathe({V(.063,-.002),V(.059,-.007),V(.053,-.004),V(.050,-.001)},V(),56,BLACK,F0(y+.098f));lathe({V(.051,-.0015),V(.030,-.0005),V(.0225,-.0006)},V(),56,CUSHION,F0(y+.098f));lathe({V(.023,-.0006),V(.018,-.008),V(.009,-.0125),V(0,-.0135)},V(),40,BLACK,F0(y+.098f));
  lathe({V(.037,0),V(.037,-.004),V(.033,-.005),V(.020,-.002)},V(),44,ALU,F0(y+.232f));lathe({V(.0205,-.002),V(.014,-.007),V(.007,-.0098),V(0,-.0105)},V(),36,BRASS,F0(y+.232f));}
 // headphone amplifier and dac, with the headphones on their stand
 {F x=-.325,z=Z-.50;soft(x-.085f,x+.085f,st+.005f,st+.052f,z,z+.17f,.004f,ALU);soft(x-.083f,x+.083f,st+.053f,st+.090f,z+.004f,z+.166f,.004f,DARK);lathe({V(0,-.020),V(.0155,-.019),V(.017,-.016),V(.0175,0)},V(),28,DARK,[=](V p){return V(x+.052f+p.x,st+.029f+p.z,z+p.y);});box(x-.066f,x-.061f,st+.027f,st+.032f,z-.0015f,z+.001f,LED);box(x-.045f,x+.010f,st+.064f,st+.079f,z+.0025f,z+.005f,LED);for(int i=0;i<2;i++)lathe({V(.0055,-.0015),V(.004,-.0015),V(.0035,.002)},V(),16,BLACK,[=](V p){return V(x-.035f+i*.026f+p.x,st+.029f+p.z,z+p.y);});
  F hz=Z-.22f;soft(x-.06f,x+.06f,st,st+.014f,hz-.05f,hz+.05f,.005f,WOOD);tube(V(x,st+.01f,hz),V(x,st+.262f,hz),.008,.008,WOOD,16);soft(x-.03f,x+.03f,st+.255f,st+.272f,hz-.025f,hz+.025f,.007f,WOOD);
  for(int k=0;k<36;k++){auto Q=[&](F t){F a=PI*t;return V(x-.083f*cosf(a),st+.172f+.112f*sinf(a),hz);};V a=Q(k/36.f),b=Q((k+1)/36.f);tube(a+V(0,0,-.011),b+V(0,0,-.011),.0035,.0035,ALU,8);tube(a+V(0,0,.011),b+V(0,0,.011),.0035,.0035,ALU,8);if(k>7&&k<28)soft(-.009,.009,-.005,.005,-.018,.018,.004f,BLACK,[=](V p){V d=norm(b-a),u(-d.y,d.x,0);V m=(a+b)*.5f;return m+d*p.x-u*(-p.y+.002f)+V(0,0,p.z);});}
  for(int e=-1;e<2;e+=2){auto E=[=](F q){return [=](V p){return V(x+e*(.083f+q-p.y),st+.152f+p.z*1.15f,hz+p.x);};};lathe({V(0,-.016),V(.034,-.015),V(.040,-.010),V(.041,0),V(.041,.012)},V(),44,DARK,E(0));lathe({V(.041,.010),V(.043,.016),V(.042,.026),V(.034,.031),V(.022,.026)},V(),44,BLACK,E(0));lathe({V(0,-.0168),V(.022,-.0165),V(.024,-.015)},V(),36,ALU,E(0));}}
 // two pots at the left of the desk: a pilea and a snake plant
 {R r{8087ull};for(int i=0;i<30;i++)r();V b(-.705,st,Z-.25);lathe({V(0,0),V(.045,0),V(.050,.004),V(.062,.088),V(.066,.098),V(.060,.099),V(.055,.085),V(0,.084)},b,52,POT);
  for(int k=0;k<24;k++){F az=k*2.39996f,el=1.38f-.95f*(k/24.f),L=.085f+.085f*(k/24.f)+.03f*r();V o=b+V(0,.085,0),d(cosf(az)*cosf(el),sinf(el),sinf(az)*cosf(el));V m=o+d*(L*.6f)+V(0,.012,0),t=o+d*L+V(0,-.004,0);tube(o,m,.0016,.0014,LEAF,6);tube(m,t,.0014,.0011,LEAF,6);V nn=norm(V(d.x*.75f,.62f,d.z*.75f-.35f)),u=norm(cross(nn,V(0,1,.2f))),w=cross(nn,u);F R0=.023f+.011f*r();grid(5,16,[=](F q,F a){F f=2*PI*a,z=q*R0;return t+u*(z*cosf(f))+w*(z*sinf(f))+nn*(.22f*z*z/R0);},LEAF);}
  V c(-.525,st,Z-.30);lathe({V(0,0),V(.052,0),V(.056,.005),V(.056,.094),V(.053,.098),V(.049,.094),V(.048,.082),V(0,.081)},c,52,SAGE);for(int k=0;k<9;k++){F az=k*2.4f+.5f,q=.004f+.0034f*k,H0=.275f-.016f*k+.05f*r();V o=c+V(q*cosf(az),.075,q*sinf(az)),out(cosf(az),0,sinf(az));F tw=az+.9f*r(),ln=.06f+.16f*k/9;V sd(cosf(tw),0,sinf(tw)),nn(-sinf(tw),0,cosf(tw));F ww=.017f+.004f*r();grid(14,4,[=](F t,F a){F s1=(a-.5f)*2,wd=ww*(t<.55f?.75f+.45f*t:(1-powf((t-.55f)/.45f,2.2f))*.9975f+.002f);return o+V(0,H0*t,0)+out*(ln*H0*t*t*1.6f)+sd*(s1*wd)+nn*(.25f*wd*s1*s1);},LEAF);}}
 // desk lamp: a jointed arm reaching in over the keyboard
 {V b(-.185,st,Z-.12),j(-.315,st+.40f,Z-.16),e(.065,st+.685f,Z-.34);lathe({V(0,0),V(.062,0),V(.064,.004),V(.060,.016),V(.012,.02),V(.010,.05)},b,44,S0+1);for(int k=-1;k<2;k+=2){V o(0,0,k*.010f);tube(b+V(0,.04,0)+o,j+o,.0042,.0042,ALU,10);tube(j+o,e+o,.0042,.0042,ALU,10);}for(V q:{j,e,b+V(0,.045,0)})tube(q+V(0,0,-.017),q+V(0,0,.017),.0115,.0115,S0+1,18);
  V ax=norm(V(.34,-.90,-.20)),u=norm(cross(ax,V(0,0,1))),w=cross(ax,u);auto T=[=](V p){return e+u*p.x+w*p.z+ax*p.y;};lathe({V(0,-.028),V(.022,-.026),V(.026,-.018),V(.028,.022),V(.044,.045),V(.074,.100),V(.083,.128),V(.0845,.130),V(.0815,.127),V(.070,.098),V(.040,.046),V(.0,.040)},V(),64,S0+1,T);lathe({V(.0,.092),V(.018,.088),V(.029,.072),V(.024,.052),V(0,.046)},V(),28,BULB,T);
  F q=.028f;V o=e+ax*.1245f;sky(o-u*q-w*q,u*(2*q),w*(2*q),V(1,.62,.33)*1.f,ax,1);}
 // computer under the desk
 soft(1.14,1.35,.02f,.47f,Z-.60f,Z-.12f,.008f,DARK);for(int i=0;i<3;i++)lathe({V(0,0),V(.056,0)},V(),36,BLACK,[=](V p){return V(1.245f+p.x,.105f+i*.135f+p.z,Z-.6015f);});box(1.158,1.164,.41,.435,Z-.6025f,Z-.598f,LED);
 // chair, turned a little away from the desk
 if(!desk){F an=.62f;V cc(.56,0,1.72);auto C=[=](V p){return V(cc.x+p.x*cosf(an)+p.z*sinf(an),p.y,cc.z-p.x*sinf(an)+p.z*cosf(an));};soft(-.225,.225,.42,.485,-.21,.21,.028f,FELT,C);soft(-.205,.205,.57,.80,-.235,-.195,.018f,FELT,C);tube(C(V(0,.40,-.12)),C(V(0,.62,-.245)),.015,.013,ALU,14);tube(V(cc.x,.08,cc.z),V(cc.x,.43,cc.z),.024,.02,ALU,20);for(int i=0;i<5;i++){F a=i*2*PI/5+.3f;V e(cc.x+.27f*cosf(a),.065,cc.z+.27f*sinf(a));tube(V(cc.x,.10,cc.z),e,.019,.013,ALU,12);lathe({V(0,-.026),V(.015,-.026),V(.026,-.012),V(.026,.012),V(.015,.026),V(0,.026)},V(),18,BLACK,[=](V p){return V(e.x+p.y,.027f+p.x,e.z+p.z);});}}
 // three frames on the wall; the pictures themselves are laid in on the page
 if(!desk)for(int i=0;i<3;i++){F cx=.215f+.46f*i,cy=1.64f,s=.19f,b=.013f;soft(cx-s-b,cx+s+b,cy+s,cy+s+b,Z-.028,Z,.003f,FRAME);soft(cx-s-b,cx+s+b,cy-s-b,cy-s,Z-.028,Z,.003f,FRAME);soft(cx-s-b,cx-s,cy-s,cy+s,Z-.028,Z,.003f,FRAME);soft(cx+s,cx+s+b,cy-s,cy+s,Z-.028,Z,.003f,FRAME);box(cx-s,cx+s,cy-s,cy+s,Z-.012,Z-.001,WHITE);}
 // rubber plant by the window
 {V b(1.70,0,Z-.36);lathe({V(0,0),V(.105,0),V(.12,.02),V(.15,.24),V(.158,.27),V(.145,.272),V(.135,.24),V(0,.235)},b,64,POT);R r{5150ull};for(int i=0;i<30;i++)r();for(int s=0;s<3;s++){V p=b+V((s-1)*.035f,.23,(s%2)*.03f),d=norm(V((s-1)*.16f,1,-.05f+.05f*s));F L=.78f+.2f*(s==1)+.1f*(s==2);int K=11;for(int k=0;k<K;k++){V q=p+d*(L/K);tube(p,q,.009f-.0004f*k,.0086f-.0004f*k,TWIG,8);d=norm(d+V((r()-.5f)*.10f,.03f,(r()-.5f)*.10f));
   if(k>1){F az=k*2.4f+s*1.3f+r()*.4f,len=.17f+.07f*r()-(k>8?.05f:0),wd=len*.27f,el=.35f+.5f*r()+(k>8?.4f:0);V out(cosf(az),0,sinf(az)),side(-sinf(az),0,cosf(az));V a0=q;grid(8,4,[=](F u,F w){F t=u,x=len*t,y=sinf(el)*x-1.9f*x*x/len*.42f;F ww=wd*powf(sinf(PI*min(.999f,powf(t,.78f))),.75f)+.001f;F s1=(w-.5f)*2;return a0+out*(x*cosf(el*.7f))+V(0,y+.10f*ww*fabsf(s1),0)+side*(s1*ww);},LEAF);}p=q;}}}
 // floor cushion
 lathe({V(0,.01),V(.22,.01),V(.29,.05),V(.305,.10),V(.285,.155),V(.20,.195),V(.05,.20),V(0,.188)},V(-1.20,.0,1.30),72,CUSHION);
 // curtain drawn aside in the opening, on a brass rail
 {F X0=1.085,X1=1.325,z0=.34,y1=2.345;grid(260,60,[=](F u,F w){F dn=1-w,y=.012f+w*(y1-.012f);F tie=1;F sp=X0+(X1-X0)*u-.045f*dn*(1-u)*(1-u)+.012f*sinf(u*9+3*dn)*dn;F ph=2*PI*6.f*(u+.018f*sinf(u*11+1)+.010f*sinf(dn*3+u*5));F am=(.020f+.016f*dn+.007f*sinf(u*13+2))*tie;F z=z0+am*sinf(ph)+.010f*dn*sinf(u*6+1+dn*2)+.006f*sinf(2*ph+1.2f*dn+.5f);F x=sp+.007f*cosf(ph)*(.4f+dn);return V(x,y,z);},CLOTH);
  tube(V(-1.53,2.365,z0),V(1.33,2.365,z0),.009,.009,BRASS,16);for(int i=0;i<10;i++){F x=X0+(X1-X0)*(i+.5f)/10;lathe({V(.0125,-.002),V(.0165,-.002),V(.0165,.002),V(.0125,.002),V(.0125,-.002)},V(),24,BRASS,[=](V p){return V(x+p.y,2.362f+p.x,z0+p.z);});}}
 // light switch beside the opening
 soft(-1.80,-1.715,1.07,1.155,-.010,.005,.003f,WHITE);soft(-1.772,-1.743,1.085,1.14,-.016,0,.003f,WHITE);
 build();
 sky(V(-7.1,.5,-4.6),V(0,2.4,0),V(0,0,3.1),skies[wc]*11.f,V(1,0,0));sky(V(1.0,.6,Z+.6),V(2.6,0,0),V(0,1.8,0),V(.30,.42,.62)*1.25f,V(0,0,-1));
 for(F mx:{m1,m2})sky(V(mx-mw,my-mh,mz-.0015f),V(2*mw,0,0),V(0,2*mh,0),V(.60,.76,.86)*.85f,V(0,0,-1));
 for(auto&l:li)if(l.g==1)l.e=V(1,.62,.33)*900.f;gloE=V(1,.60,.32)*34.f;
 sky(V(1.5,2.86,.55),V(1.2,0,0),V(0,0,1.3),V(1,.63,.36)*5.2f,V(-.2,-1,0),1);sky(V(-2.8,2.86,.45),V(1.6,0,0),V(0,0,1.0),V(1,.60,.34)*2.6f,V(0,-1,0),2);   // the soft bounce a ceiling gives, from just out of sight
 }
 V eye(-.10,1.36,-5.6);if(shelf)eye=V(0,1.95,-5.6);
 if(getenv("ANCHORS")&&!shelf){const F D0=-1.55,D1=1.35,DH=2.42,Z=3.02,st=.735,mw=.300f,mh=.172f,my=st+.130f+mh,mz=Z-.36f,m1=.365f,m2=.983f;auto pr=[&](const char*n,V p){F k=-eye.z/(p.z-eye.z);F X=eye.x+(p.x-eye.x)*k,Y=eye.y+(p.y-eye.y)*k;printf("%-10s left %.4f%% top %.4f%%  1m = %.4f%% of width\n",n,100*(X-x0)/(x1-x0),100*(y1-Y)/(y1-y0),100*k/(x1-x0));};pr("frame",V(.215f,1.64,Z-.028));pr("sleeve",V(-1.165,1.2505,Z-.032));for(F mx:{m1,m2}){pr("screenTL",V(mx-mw,my+mh,mz));pr("screenBR",V(mx+mw,my-mh,mz));}pr("meterTL",V(-1.740f,.262,Z-.4435));pr("meterBR",V(-1.618f,.185,Z-.4435));pr("switch",V(-1.7575,1.1125,-.01));pr("door",V((D0+D1)/2,DH,0));pr("floor",V(0,0,0));printf("%zu triangles\n",tr.size());return 0;}
 size_t P=(size_t)W*Hh;vector<F> A(P*18),B(P*18),gd(P*7);atomic<int> row(0);vector<thread> ts;int ns=sqrtf((F)N);ns+=ns&1;
 for(int t=0;t<8;t++)ts.emplace_back([&]{for(int y;(y=row++)<Hh;){if(y%(Hh/10)==0){fprintf(stderr,"%d%% ",y*100/Hh);fflush(stderr);}R r{(uint64_t)(y+1)*0x9E3779B97F4A7C15ull^88172645463325252ull};for(int i=0;i<9;i++)r();for(int x=0;x<W;x++){V s[2][6];size_t at=(size_t)y*W+x;F*g=&gd[at*7];
  for(int a=0;a<ns*ns;a++){F u=(x+(a%ns+r())/ns)/W,w=(y+(a/ns+r())/ns)/Hh;V p(x0+(x1-x0)*u,y1-(y1-y0)*w,0);V one[6];F gg[7]={0};trace(eye,norm(p-eye),r,one,gg);bool bad=false;auto B_=[&](F f){uint32_t q;__builtin_memcpy(&q,&f,4);if((q&0x7f800000u)==0x7f800000u)bad=true;};for(auto&o:one){B_(o.x);B_(o.y);B_(o.z);}for(F f:gg)B_(f);if(!bad){V*S=s[(a+a/ns)&1];for(int k=0;k<6;k++)S[k]=S[k]+one[k];for(int k=0;k<7;k++)g[k]+=gg[k];}}
  for(int k=0;k<7;k++)g[k]/=ns*ns;for(int l=0;l<6;l++)for(int k=0;k<3;k++){A[at*18+l*3+k]=s[0][l][k]*2/(ns*ns);B[at*18+l*3+k]=s[1][l][k]*2/(ns*ns);}}}});
 for(auto&t:ts)t.join();FILE*f=fopen(fn,"wb");fwrite(&W,4,1,f);fwrite(&Hh,4,1,f);fwrite(A.data(),4,A.size(),f);fwrite(B.data(),4,B.size(),f);fwrite(gd.data(),4,gd.size(),f);fclose(f);}
