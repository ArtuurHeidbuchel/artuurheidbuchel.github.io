// Denoise each layer: divide out the surface colour, then an edge-avoiding wavelet filter steered by
// normals, depth and the measured noise (the difference between two half-renders).   dn in.raw out.raw
#include <cstdio>
#include <cmath>
#include <vector>
#include <thread>
#include <algorithm>
using namespace std; typedef vector<float> B;
int W,H; template<class T> void rows(T f){vector<thread> t;for(int k=0;k<8;k++)t.emplace_back([=]{for(int y=k;y<H;y+=8)f(y);});for(auto&x:t)x.join();}
int main(int c,char**v){FILE*f=fopen(v[1],"rb");fread(&W,4,1,f);fread(&H,4,1,f);size_t N=(size_t)W*H;B a(N*18),b(N*18),g(N*7),out(N*9);fread(a.data(),4,a.size(),f);fread(b.data(),4,b.size(),f);fread(g.data(),4,g.size(),f);fclose(f);
for(int l=0;l<6;l++){bool dem=l<3;B m(N*3),var(N),t(N*3),tv(N);
 for(size_t i=0;i<N;i++){float e=0;for(int k=0;k<3;k++){float d=dem?max(g[i*7+k],.02f):1,p=a[i*18+l*3+k]/d,q=b[i*18+l*3+k]/d;m[i*3+k]=(p+q)/2;e+=(p-q)*(p-q)/12;}var[i]=e;}
 // fireflies: nothing may be much brighter than the third-brightest of its neighbours
 {B s=m;rows([&](int y){for(int x=0;x<W;x++){float n[9];int c=0;for(int dy=-1;dy<2;dy++)for(int dx=-1;dx<2;dx++)if(dx||dy){int X=min(W-1,max(0,x+dx)),Y=min(H-1,max(0,y+dy));size_t j=(size_t)Y*W+X;n[c++]=s[j*3]+s[j*3+1]+s[j*3+2];}sort(n,n+c);size_t i=(size_t)y*W+x;float q=s[i*3]+s[i*3+1]+s[i*3+2],lim=n[c-3]*1.15f+1e-6f;if(q>lim){float r=lim/q;for(int k=0;k<3;k++)m[i*3+k]*=r;var[i]*=r*r;}}});}
 {B s=var;rows([&](int y){for(int x=0;x<W;x++){float q=0,w=0;for(int dy=-3;dy<4;dy++)for(int dx=-3;dx<4;dx++){int X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;q+=s[(size_t)Y*W+X];w++;}var[(size_t)y*W+x]=q/w;}});}
 const float K[3]={.375f,.25f,.0625f};
 for(int it=0;it<5;it++){int st=1<<it;rows([&](int y){for(int x=0;x<W;x++){size_t i=(size_t)y*W+x;float*G=&g[i*7];float sc[3]={0,0,0},sw=0,sv=0,sd=3.2f*sqrtf(var[i])+1e-5f;
  for(int dy=-2;dy<3;dy++)for(int dx=-2;dx<3;dx++){int X=x+dx*st,Y=y+dy*st;if(X<0||Y<0||X>=W||Y>=H)continue;size_t j=(size_t)Y*W+X;float*Q=&g[j*7];
   float dn=0,dc=0,da=0;for(int k=0;k<3;k++){dn+=(G[3+k]-Q[3+k])*(G[3+k]-Q[3+k]);dc+=(m[i*3+k]-m[j*3+k])*(m[i*3+k]-m[j*3+k]);da+=(G[k]-Q[k])*(G[k]-Q[k]);}
   float dz=fabsf(G[6]-Q[6])/(.012f*max(G[6],.01f)*(1+.35f*st*(abs(dx)+abs(dy))*900.f/W));
   float w=K[abs(dx)]*K[abs(dy)]*expf(-dn/(dem?.010f:.03f)-dz*dz-sqrtf(dc)/sd-(dem?da/.03f:0));sw+=w;sv+=w*w*var[j];for(int k=0;k<3;k++)sc[k]+=w*m[j*3+k];}
  for(int k=0;k<3;k++)t[i*3+k]=sc[k]/sw;tv[i]=sv/(sw*sw);}});swap(m,t);swap(var,tv);}
 for(size_t i=0;i<N;i++)for(int k=0;k<3;k++)out[i*9+(l%3)*3+k]+=m[i*3+k]*(dem?max(g[i*7+k],.02f):1);}
f=fopen(v[2],"wb");fwrite(&W,4,1,f);fwrite(&H,4,1,f);fwrite(out.data(),4,out.size(),f);fclose(f);}
