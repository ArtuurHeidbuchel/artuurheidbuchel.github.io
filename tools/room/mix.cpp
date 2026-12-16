// mix the layers, tone-map, write a PPM
//   mix in.raw out.ppm evening desk-lamp globe-lamp exposure [paint-brightness metres-across]
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <algorithm>
// brush strokes: noise drawn out sideways, where the paint went on thinner
static float h2(int x,int y){unsigned n=x*374761393u+y*668265263u;n=(n^(n>>13))*1274126177u;return((n^(n>>16))&65535)/65535.f;}
static float vn(float x,float y){int i=floorf(x),j=floorf(y);float u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);return(h2(i,j)*(1-u)+h2(i+1,j)*u)*(1-v)+(h2(i,j+1)*(1-u)+h2(i+1,j+1)*u)*v;}
static float thin(float x,float y){y+=.02f*x;float n=.45f*vn(x*3,y*190)+.35f*vn(x*5+9,y*330)+.2f*vn(x*9,y*9+5);return std::max(0.f,(n-.45f));}
int main(int c,char**v){FILE*f=fopen(v[1],"rb");int W,H;fread(&W,4,1,f);fread(&H,4,1,f);std::vector<float>a((size_t)W*H*9);fread(a.data(),4,a.size(),f);fclose(f);float w[3]={(float)atof(v[3]),(float)atof(v[4]),(float)atof(v[5])},e=atof(v[6]);
f=fopen(v[2],"wb");fprintf(f,"P6 %d %d 65535\n",W,H);for(size_t i=0;i<(size_t)W*H;i++){float x[3];for(int k=0;k<3;k++){x[k]=0;for(int g=0;g<3;g++)x[k]+=a[i*9+g*3+k]*w[g]*e;}
 if(c>7){/* the same wall as cream paint would look on it */const float p[3]={.90f/.105f,.80f/.160f,.64f/.088f};float m=atof(v[8]),n=thin(i%W*m/W,i/W*m/W);for(int k=0;k<3;k++){float wall=x[k];x[k]*=p[k];x[k]=atof(v[7])*powf(std::max(x[k],1e-5f),.36f);x[k]+=(wall-x[k])*std::min(n,.3f)*.55f;}}
 float t=.10f,s=(x[0]+x[1]+x[2])/3;for(int k=0;k<3;k++){float y=x[k]*(1-t)+s*t;y=(y*(1.9f*y+.06f))/(y*(1.9f*y+.75f)+.16f);y=std::min(1.f,std::max(0.f,y));y=y<.0031308f?12.92f*y:1.055f*powf(y,1/2.4f)-.055f;if(c>7){const float warm[3]={1.075f,1.f,.865f};y*=warm[k];}{float n=(rand()%2048-1023.5f)/2048*.9f/255;int q=(int)(std::min(1.f,std::max(0.f,y+n))*65535+.5f);fputc(q>>8,f);fputc(q&255,f);}}}}
