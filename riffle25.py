"""Riffle 2.5 | Single-riffle research preview. See README for usage."""
import sys

# vision
"""Detect rapid bright crossings on a symmetric grid, independently per packet."""
import numpy as np
from scipy.ndimage import uniform_filter1d, median_filter
from scipy.signal import find_peaks

def detect(x):
    if x.ndim!=3 or x.shape[1:]!=(512,910) or not 9<=len(x)<=4096:
        raise ValueError('expected 9–4096 upright grayscale frames at 910 by 512')
    events=[]
    for side,y in enumerate([x,x[:,:,::-1]]):
        # Local, two-sided temporal contrast removes static print and slow movement.
        v=y[:,250:410:4,230:430:4].astype('f')
        a=np.zeros_like(v)
        for d in [1,2,3]:
            u=v[d:-d]-np.maximum(v[:-2*d],v[2*d:])
            np.maximum(a[d:-d],u,out=a[d:-d])
        tiles=np.clip(a-12,0,70).reshape(len(x),4,10,5,10).mean((2,4))
        score=np.sort(tiles.reshape(len(x),20))[:,-3:].mean(1)
        for t in find_peaks(score,height=5,distance=3)[0]:
            if score[t]<.40*score[max(0,t-8):t+1].max(): continue
            j,k=np.unravel_index(tiles[t].argmax(),(4,5))
            events.append([int(t),side,round(float(score[t]),2),int(250+40*k if not side else 659-40*k),int(270+40*j)])
    return sorted(events)
def track(x):
    # Reflect the right packet so both inner edges have a negative gradient.
    profile=x[:,245:275:3,245:455].mean(1).astype('f')
    smooth=uniform_filter1d(profile,12,axis=1)
    contrast=smooth[:,75:190]-smooth[:,95:210]
    path=median_filter(contrast,size=(9,1),mode='nearest')
    # Dynamic programming. Disallow jumps larger than 6 pixels per frame.
    score=np.zeros(path.shape[1])
    back=[]
    for v in path:
        padded=np.pad(score,6,constant_values=-np.inf)
        choices=np.lib.stride_tricks.sliding_window_view(padded,13)-4*np.abs(np.arange(-6,7))
        back.append(choices.argmax(1)-6)
        score=choices.max(1)+np.maximum(v-20,0)-.07*np.abs(np.arange(len(v))-65)
    k=int(score.argmax())
    loc=[]
    for b in reversed(back):
        loc.append(k)
        k+=int(b[k])
    loc=np.array(loc[::-1])
    center=loc+330
    strength=path[np.arange(len(x)),loc]
    # Local bright band width is an apparent thickness proxy only.
    band=profile[np.arange(len(x))[:,None],center[:,None]-245-np.arange(1,81)]
    width=np.sum(band>150,axis=1)
    return center,strength,width


def extract_features(x):
    from collections import Counter
    events=detect(x)
    counts=Counter(e[0] for e in events)
    labels=[k if counts[t]==1 else 2 for t,k,*_ in reversed(events)]
    widths=[track(y)[2] for y in (x,x[:,:,::-1])]
    endpoint=None
    for i in range(3*len(x)//4,len(x)-9):
        w=[float(np.median(y[i:i+10])) for y in widths]
        if min(w)<=10 and max(w)>=20:
            s=int(np.argmax(w))
            ref=float(np.median(widths[s][:max(1,len(x)//8)]))
            endpoint=dict(side=s,frame=i,width=w[s],initial=ref)
            break
    return dict(events=events,labels=labels if len(labels)<=100 else [],
                frames=len(x),endpoint=endpoint)

# align
"""Two known packets, uncut, order-preserving. Event states count consumed labels."""
import numpy as np

class Alignment:
    def __init__(self,labels,n=26,m=26,q=.85,miss=.20,double=.04,noise=.05):
        if not (0<q<1 and 0<miss<1 and 0<=double<1-miss and 0<noise<1
                and set(labels)<={0,1,2} and n>=0 and m>=0):
            raise ValueError('invalid alignment')
        size=len(labels)+1
        if size>201:raise ValueError('reduce spurious peaks before alignment')
        delta=np.arange(size)[None,:]-np.arange(size)[:,None]
        extra=(1-noise)*np.where(delta>=0,(noise/2)**np.maximum(delta,0),0)
        self.step=[]
        for side in (0,1):
            a=np.where(np.array(labels)==2,.5,np.where(np.array(labels)==side,q,1-q))
            emit=np.eye(size)*miss+np.diag(a*(1-miss-double),1)
            if size>2:emit+=np.diag(double*a[:-1]*a[1:],2)
            self.step.append(extra@emit)
        self.n,self.m=n,m
        self.forward=np.eye(size)[0]
        self.z=np.zeros((n+1,m+1,size))
        self.z[0,0]=extra[:,-1]
        for i in range(n+1):
            for j in range(m+1):
                if i:self.z[i,j]+=i/(i+j)*(self.step[0]@self.z[i-1,j])
                if j:self.z[i,j]+=j/(i+j)*(self.step[1]@self.z[i,j-1])
        if self.z[n,m,0]<=0:raise ArithmeticError('zero evidence')

    def next(self):
        i,j=self.n,self.m
        if not i+j:raise StopIteration
        if not i:return 0.
        if not j:return 1.
        return float(np.clip(i/(i+j)*(self.forward@self.step[0]@self.z[i-1,j])/
                             (self.forward@self.z[i,j]),0,1))

    def reveal(self,k):
        if k not in (0,1) or not (self.n,self.m)[k]:raise ValueError('packet exhausted')
        self.forward=self.forward@self.step[k]
        self.forward/=self.forward.sum()
        self.n-=1-k
        self.m-=k

# engine
"""Sequential probabilities. No access to final deal in the forecasting object."""
import numpy as np

class Predictor:
    def __init__(self,left,right,labels=(),burst=True,weight=.25):
        cards=list(left)+list(right)
        if not left or not right or len(cards)!=len(set(cards)) or not 0<=weight<=1:
            raise ValueError('expected two disjoint, nonempty packets and a probability')
        self.packets=[list(left),list(right)]
        self.alignment=Alignment(list(labels),len(left),len(right))
        self.weight=weight if {0,1}.issubset(labels) else 0.
        self.burst=burst
        self.last=None
        self.opening=True
        self.draw=0
        self.exceptions=[]

    def sides(self):
        n,m=map(len,self.packets)
        if not n+m:
            raise StopIteration
        u=n/(n+m)
        p=self.alignment.next()
        if not n or not m:
            return u,u
        if self.burst and self.opening and self.last is not None:
            # A separate opening phase. Do not count the same cue twice.
            return ((.8,.8) if self.last==0 else (.2,.2))
        return u,p

    def forecast(self):
        a,b=self.sides()
        left=a+(b-a)*self.weight
        out={}
        for packet,side in zip(self.packets,[left,1-left]):
            if not packet:
                continue
            # Small escape probability for slips, concentrated on short reversals.
            k=min(6,len(packet))
            for j,c in enumerate(packet):
                p=.002/len(packet)
                if j==0:
                    p+=.978 if k>1 else .998
                elif j<k:
                    p+=.02/(k-1)
                out[c]=side*p
        return out

    def reveal(self,c):
        k=next((s for s,p in enumerate(self.packets) if c in p),None)
        if k is None:
            raise ValueError('duplicate or unknown reveal')
        a,b=self.sides()
        if k:
            a,b=1-a,1-b
        if a!=b:
            self.weight=self.weight*b/((1-self.weight)*a+self.weight*b)
        p=self.packets[k]
        i=p.index(c)
        if i:
            self.exceptions.append((self.draw+1,c,i+1))
            if i<6:
                p[:i]=p[:i][::-1]
        p.pop(i)
        self.alignment.reveal(k)
        if self.last is not None and k!=self.last:
            self.opening=False
        self.last=k
        self.draw+=1

def score(r,labels=(),burst=True,weight=.25):
    model=Predictor(r['left'],r['right'],labels,burst,weight)
    if len(r['deal'])!=len(r['left'])+len(r['right']):
        raise ValueError('incomplete deal')
    results=[]
    for i,c in enumerate(r['deal']):
        dist=model.forecast()
        best=max(dist.values())
        picks=sorted(k for k,p in dist.items() if abs(p-best)<1e-12)
        results.append(dict(draw=i+1,actual=c,pick='/'.join(picks),prob=dist[c],
                        credit=float(c in picks)/len(picks),bits=float(-np.log2(dist[c])),
                        weight=model.weight))
        model.reveal(c)
    return results[:-1]

# bench
"""Recompute draw-by-draw retrospective scores and paired negative controls."""
import csv,itertools,json
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parent
cases=[{'left': ['3H', '4D', 'AD', 'QS', 'KH', '7D', 'AC', '9S', '6D', '5C', 'JS', '7C', '4H', 'QH', '7H', '3D', '8H', '9H', 'TD', 'TS', 'QD', '6H', '7S', 'KC', 'KS', 'AS'], 'right': ['JC', '5D', '9D', '8S', 'QC', '2H', '4C', '2C', '8D', 'AH', '2S', '3S', 'JD', '4S', '8C', '2D', '6S', '5S', 'KD', '5H', 'JH', 'TH', '9C', '6C', '3C', 'TC'], 'deal': ['JC', '5D', '9D', '8S', 'QC', '2H', '4C', '2C', '3H', '4D', '8D', 'AD', 'QS', 'KH', 'AH', '2S', '7D', '3S', 'JD', 'AC', '4S', '8C', '9S', '2D', '6D', '6S', '5C', 'JS', '5S', '7C', 'KD', '4H', 'QH', '5H', '7H', '3D', 'JH', '8H', '9H', 'TD', 'TS', 'TH', 'QD', '9C', '6C', '6H', '7S', '3C', 'KC', 'KS', 'TC', 'AS'], 'legacy': [1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1], 'source': 'IMG_0951.MOV', 'window': [0, 441], 'sha256': '96dbbb44433694c9f32c53388e004d686b58677493f1331c0ab8be26b768d013', 'events': [[42, 1, 12.24, 539, 310], [91, 0, 5.02, 410, 390], [102, 1, 15.03, 539, 310], [134, 1, 12.04, 579, 390], [142, 1, 15.28, 579, 390], [143, 0, 5.37, 410, 390], [148, 1, 12.22, 539, 310], [169, 0, 7.63, 370, 390], [174, 0, 5.54, 410, 390], [192, 1, 16.86, 539, 270], [206, 0, 5.22, 370, 390], [220, 0, 7.77, 370, 390], [227, 1, 10.1, 539, 310], [249, 1, 13.58, 539, 310], [271, 0, 10.68, 410, 390], [273, 1, 15.64, 539, 350], [289, 0, 8.93, 370, 390], [292, 1, 16.24, 539, 350], [318, 0, 5.64, 370, 390], [332, 1, 25.65, 539, 350], [334, 0, 6.02, 410, 270], [340, 1, 22.57, 539, 350], [356, 1, 28.93, 539, 350], [362, 0, 5.18, 410, 390], [364, 1, 24.98, 539, 350], [374, 1, 23.92, 539, 350], [383, 0, 10.01, 410, 390], [388, 1, 36.7, 539, 350], [392, 1, 25.56, 539, 310], [399, 0, 18.53, 370, 390], [404, 1, 50.46, 539, 350], [418, 0, 43.79, 370, 390], [419, 1, 9.2, 499, 390], [424, 1, 8.3, 579, 310], [429, 1, 62.44, 539, 350], [436, 1, 63.21, 539, 270]], 'labels': [1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1], 'frames': 442, 'endpoint': {'side': 1, 'frame': 414, 'width': 44.0, 'initial': 76.0}, 'moving': [1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 1, 1]}, {'left': ['5C', 'JS', '5S', '7C', 'KD', '4H', 'QH', '5H', '7H', '3D', 'JH', '8H', '9H', 'TD', 'TS', 'TH', 'QD', '9C', '6C', '6H', '7S', '3C', 'KC', 'KS', 'TC', 'AS'], 'right': ['JC', '5D', '9D', '8S', 'QC', '2H', '4C', '2C', '3H', '4D', '8D', 'AD', 'QS', 'KH', 'AH', '2S', '7D', '3S', 'JD', 'AC', '4S', '8C', '9S', '2D', '6D', '6S'], 'deal': ['JC', '5D', '9D', '8S', 'QC', '2H', '4C', '2C', '3H', '4D', '8D', 'AD', '5C', 'JS', '5S', 'QS', '7C', 'KD', '4H', 'QH', 'KH', '5H', '7H', 'AH', '3D', '2S', 'JH', '8H', '7D', '9H', 'TD', 'TS', 'TH', '3S', 'QD', 'JD', 'AC', '9C', '6C', '4S', '6H', '7S', '8C', '3C', 'KC', '9S', '2D', '6D', '6S', 'KS', 'TC', 'AS'], 'legacy': [1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1], 'source': 'IMG_0959.MOV', 'window': [6368, 6643], 'sha256': 'b96bf49397596697f5bf56a30993f08d8c46a372e7af5598d9dbdb0de0fab9f4', 'events': [[10, 1, 18.12, 539, 390], [38, 1, 13.4, 539, 390], [55, 1, 14.7, 539, 390], [62, 0, 5.94, 370, 310], [68, 0, 6.66, 370, 310], [69, 1, 14.19, 579, 390], [76, 1, 7.97, 539, 310], [81, 1, 7.0, 539, 350], [86, 1, 6.13, 539, 350], [91, 0, 5.12, 410, 390], [92, 1, 5.22, 499, 310], [96, 0, 7.59, 410, 390], [104, 1, 15.07, 539, 390], [111, 0, 5.87, 410, 390], [119, 1, 16.13, 579, 390], [122, 1, 6.86, 539, 310], [132, 0, 9.99, 370, 390], [135, 1, 11.53, 579, 390], [139, 1, 6.58, 539, 310], [143, 1, 17.34, 539, 310], [153, 1, 16.9, 579, 390], [154, 0, 10.69, 370, 390], [165, 0, 6.9, 370, 390], [171, 0, 7.44, 410, 310], [176, 0, 9.35, 370, 390], [178, 1, 17.74, 579, 390], [183, 1, 10.43, 579, 270], [185, 0, 8.43, 410, 310], [188, 0, 9.01, 410, 390], [193, 0, 8.18, 370, 390], [194, 1, 17.07, 579, 390], [198, 1, 9.24, 579, 270], [202, 0, 7.8, 410, 310], [202, 1, 7.61, 579, 270], [205, 0, 12.22, 410, 390], [206, 1, 18.48, 579, 390], [209, 0, 8.03, 410, 390], [212, 0, 8.72, 410, 310], [216, 1, 9.75, 579, 270], [221, 1, 8.25, 539, 310], [222, 0, 10.05, 410, 310], [224, 1, 6.81, 499, 390], [228, 0, 9.07, 410, 310], [231, 0, 7.67, 410, 390], [232, 1, 16.12, 579, 390], [235, 0, 47.12, 410, 310], [236, 1, 12.76, 499, 350], [240, 1, 10.06, 579, 270], [246, 1, 12.71, 539, 310], [252, 1, 11.43, 539, 310], [256, 1, 6.3, 579, 270], [261, 1, 10.94, 579, 390], [264, 0, 17.89, 330, 270], [266, 1, 29.28, 579, 390]], 'labels': [1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 2, 2, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1], 'frames': 276, 'endpoint': {'side': 1, 'frame': 231, 'width': 44.0, 'initial': 63.0}, 'moving': [1, 1, 1, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0, 0]}, {'left': ['TD', '9H', '7D', '8H', 'JH', '2S', '3D', 'AH', '7H', '5H', 'KH', 'QH', '4H', 'KD', '7C', 'QS', '5S', 'JS', '5C', 'AD', '8D', '4D', '3H', '2C', '4C', '2H', 'QC', '8S', '9D', '5D', 'JC'], 'right': ['AS', 'TC', 'KS', '6S', '6D', '2D', '9S', 'KC', '3C', '8C', '7S', '6H', '4S', '6C', '9C', 'AC', 'JD', 'QD', '3S', 'TH', 'TS'], 'deal': ['JH', '8H', '7D', '9H', 'TD', 'AS', 'TC', 'KS', '2S', '3D', 'AH', '7H', '5H', '6S', '6D', 'KH', 'QH', '4H', '2D', 'KD', '7C', '9S', 'KC', 'QS', '3C', '5S', 'JS', '8C', '5C', '7S', 'AD', '6H', '8D', '4S', '6C', '4D', '3H', '2C', '9C', 'AC', '4C', 'JD', 'QD', '2H', '3S', 'QC', '8S', '9D', 'TH', '5D', 'JC', 'TS'], 'legacy': [1, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 1], 'source': 'IMG_0960.MOV', 'window': [6578, 6818], 'sha256': 'fcaa17e70f940b348d1df05bd7d31dcf4a6ae992839cdfacf1f7740b0001392a', 'events': [[7, 0, 31.74, 330, 390], [23, 1, 6.01, 499, 310], [24, 0, 25.3, 330, 390], [40, 0, 25.29, 330, 390], [46, 0, 23.09, 330, 390], [60, 0, 22.87, 330, 390], [60, 1, 7.53, 579, 390], [71, 1, 7.84, 499, 270], [75, 0, 12.46, 330, 390], [82, 1, 6.03, 499, 270], [88, 1, 9.82, 499, 270], [89, 0, 12.17, 330, 390], [102, 0, 13.79, 330, 390], [108, 0, 12.5, 330, 390], [110, 1, 7.95, 499, 270], [115, 1, 9.28, 499, 270], [123, 0, 12.38, 290, 390], [130, 1, 7.62, 499, 270], [132, 0, 17.14, 330, 390], [138, 1, 5.81, 499, 270], [141, 0, 18.51, 330, 390], [147, 1, 11.94, 499, 270], [149, 0, 21.59, 330, 390], [159, 0, 14.85, 330, 390], [161, 1, 7.36, 579, 390], [166, 0, 21.56, 330, 390], [168, 1, 9.37, 499, 390], [172, 1, 9.85, 499, 270], [175, 0, 18.98, 330, 390], [179, 0, 16.14, 330, 390], [181, 1, 14.38, 499, 390], [182, 0, 16.33, 330, 390], [187, 0, 36.27, 410, 390], [188, 1, 25.97, 499, 270], [194, 0, 44.4, 330, 390], [197, 1, 24.45, 499, 270], [201, 1, 29.88, 499, 270], [205, 0, 11.51, 410, 390], [205, 1, 28.38, 539, 390], [215, 0, 37.54, 290, 270], [225, 1, 21.27, 499, 310], [237, 1, 5.37, 579, 390]], 'labels': [1, 1, 0, 2, 2, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 2, 2, 0, 0, 0, 1, 0], 'frames': 241, 'endpoint': {'side': 0, 'frame': 200, 'width': 41.0, 'initial': 61.0}, 'moving': [1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 1]}, {'left': ['TS', 'JC', '5D', 'TH', '9D', '8S', 'QC', '3S', '2H', 'QD', 'JD', '4C', 'AC', '9C', '2C', '3H', '4D', '6C', '4S', '8D', '6H', 'AD', '7S', '5C', '8C', 'JS', '5S', '3C', 'QS'], 'right': ['KC', '9S', '7C', 'KD', '2D', '4H', 'QH', 'KH', '6D', '6S', '5H', '7H', 'AH', '3D', '2S', 'KS', 'TC', 'AS', 'TD', '9H', '7D', '8H', 'JH'], 'deal': ['KC', '9S', '7C', 'KD', '2D', '4H', 'QH', 'KH', '6D', 'TS', 'JC', '5D', 'TH', '9D', '6S', '8S', 'QC', '5H', '3S', '2H', '7H', 'QD', 'JD', '4C', 'AH', 'AC', '9C', '3D', '2C', '2S', '3H', '4D', 'KS', '6C', 'TC', '4S', '8D', 'AS', '6H', 'AD', 'TD', '7S', '5C', '9H', '8C', '7D', 'JS', '5S', '8H', '3C', 'QS', 'JH'], 'legacy': [1, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 1], 'source': 'IMG_0961.mov', 'window': [1690, 1960], 'sha256': '04fe74a7c64472db453fc68f7fd3b3369b17ef053609a7f63eb4f7bc175ced4e', 'events': [[57, 1, 6.88, 499, 390], [96, 1, 8.43, 499, 390], [111, 1, 6.6, 499, 350], [143, 1, 5.33, 499, 390], [157, 0, 5.68, 370, 350], [171, 1, 6.27, 499, 390], [182, 1, 5.66, 499, 390], [188, 0, 5.47, 330, 390], [191, 1, 8.24, 499, 390], [195, 0, 7.28, 330, 350], [199, 1, 9.64, 499, 350], [201, 0, 5.34, 330, 350], [204, 0, 10.95, 370, 310], [207, 0, 12.14, 370, 310], [211, 0, 14.03, 370, 310], [213, 1, 9.72, 499, 310], [215, 0, 6.14, 370, 310], [221, 0, 10.65, 370, 310], [224, 1, 8.13, 499, 350], [225, 0, 11.76, 370, 310], [228, 0, 16.23, 370, 310], [233, 0, 42.49, 370, 310], [238, 1, 25.06, 499, 390], [243, 0, 5.77, 410, 390], [243, 1, 13.05, 619, 350], [247, 1, 25.54, 499, 270], [257, 0, 59.47, 290, 270], [262, 1, 17.36, 499, 270], [267, 1, 9.52, 499, 350]], 'labels': [1, 1, 0, 1, 2, 2, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1], 'frames': 271, 'endpoint': {'side': 1, 'frame': 230, 'width': 41.5, 'initial': 69.0}, 'moving': [1, 1, 1, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]}]
methods=['counts','run','legacy','moving','labels']
def evaluate(r,m):
    return score(r,r.get(m,[]),m!='counts')
def loss(r,s):
    return sum(d['bits'] for d in score(r,s))
def controls(rows):
    a=np.array([[loss(r,s['labels']) for s in rows] for r in rows])
    values=[a[range(len(rows)),p].sum() for p in itertools.permutations(range(len(rows)))]
    print('True pairing rank',1+sum(x<values[0]-1e-9 for x in values),'of',len(values))
    for r in rows:
        s=r['labels']
        vals=[loss(r,s[i:]+s[:i]) for i in range(len(s))]
        print(r['source'],'rotations matching or beating true',sum(x<=vals[0]+1e-9 for x in vals[1:]),'of',len(s)-1)
    for i in range(len(rows)):
        rest=rows[:i]+rows[i+1:]
        print('Excluding',rows[i]['source'],'bits gained',round(sum(loss(r,[])-loss(r,r['labels']) for r in rest),3))
def benchmark():
    with (root/'draws.csv').open('w',newline='') as f:
        w=csv.DictWriter(f,['trial','model','draw','actual','pick','prob','credit','bits','weight'])
        w.writeheader()
        for m in methods:
            clean=[]
            for i,r in enumerate(cases,7):
                ds=evaluate(r,m)
                w.writerows(dict(trial=i,model=m,**d) for d in ds)
                if i!=9:clean+=ds
                else:stress=ds
            print(m,*[(sum(d['credit'] for d in ds),round(np.mean([d['bits'] for d in ds]).item(),6)) for ds in [clean,stress]])
    controls([cases[i] for i in (0,1,3)])
    for r in cases:
        e=r['endpoint']
        k=round(len(r[['left','right'][e['side']]])*e['width']/e['initial'])
        print(r['source'],'apparent opening size',k,'observed',next(j for j,c in enumerate(r['deal']) if (c in r['left'])!=(r['deal'][0] in r['left'])))

# trial
"""Freeze before revealing. Use a separate file for each lock."""
import argparse,hashlib,json,subprocess
from pathlib import Path
import numpy as np

def digest(data):
    return hashlib.sha256(data).hexdigest()

def build():
    return {Path(__file__).name:digest(Path(__file__).read_bytes())}

def extract(movie,lo,hi):
    if not 0<=lo<=hi or not 9<=hi-lo+1<=900:
        raise ValueError('select 9 to 900 consecutive frames')
    raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(movie),'-map','0:v:0',
        '-vf',f'trim=start_frame={lo}:end_frame={hi+1},scale=910:512,format=gray',
        '-fps_mode','passthrough','-f','rawvideo','-'])
    return np.frombuffer(raw,dtype='u1').reshape(hi-lo+1,512,910)

def freeze(a):
    cards=a.deck.read_text().split()
    if sorted(cards)!=sorted(r+s for r in 'A23456789TJQK' for s in 'CDHS'):
        raise ValueError('require a full top-first deck with T for ten')
    n=cards.index(a.bottom)+1
    if n==52:
        raise ValueError('specify the bottom of the original top packet')
    l,r=cards[:n],cards[n:]
    if a.side=='right':
        l,r=r,l
    z=extract_features(extract(a.movie,a.lo,a.hi))
    if len(z["events"])>100:
        z.update(labels=[],warning='high event count, reverting to no camera')
    rec=dict(build=build(),sha256=digest(a.movie.read_bytes()),window=[a.lo,a.hi],
             left=l,right=r,**z)
    rec['first']=Predictor(l,r,z['labels']).forecast()
    blob=json.dumps(rec,sort_keys=True,indent=1).encode()
    with a.lock.open('xb') as f:
        f.write(blob)
    print('Record SHA256',digest(blob))
    print('Video SHA256',rec['sha256'])
    print('Usable labels',len(z['labels']))
    print(sorted(rec['first'].items(),key=lambda x:-x[1])[:3])

def replay(a):
    blob=a.lock.read_bytes()
    if digest(blob)!=a.digest:
        raise ValueError('forecast changed')
    rec=json.loads(blob)
    if rec['build']!=build():
        raise ValueError('code changed')
    deal=a.deal.read_text().split()
    if len(deal)>52:
        raise ValueError('too many reveals')
    for name,labels,burst in [('counts',[],False),('run',[],True),('moving',rec['labels'],True)]:
        p=Predictor(rec['left'],rec['right'],labels,burst)
        for card in deal:
            p.reveal(card)
        if len(deal)<52:
            print(name,sorted(p.forecast().items(),key=lambda x:-x[1])[:3])
        else:
            rows=score(dict(rec,deal=deal),labels,burst)
            print(name,sum(t['credit'] for t in rows),np.mean([t['bits'] for t in rows]))
        print('Unexpected reveals',p.exceptions)

def cli():
    parser=argparse.ArgumentParser()
    sub=parser.add_subparsers(required=True)
    f=sub.add_parser('freeze')
    for name,t in [('movie',Path),('lo',int),('hi',int),('deck',Path),('bottom',str),('side',str),('lock',Path)]:
        f.add_argument(name,type=t,**({'choices':['left','right']} if name=='side' else {}))
    f.set_defaults(action=freeze)
    s=sub.add_parser('score')
    s.add_argument('lock',type=Path)
    s.add_argument('digest')
    s.add_argument('deal',type=Path)
    s.set_defaults(action=replay)
    args=parser.parse_args()
    args.action(args)

# test_lab
import unittest
import numpy as np

class Lab(unittest.TestCase):

    def test_unknown(self):
        p=Predictor('ab','cd')
        p.reveal('a')
        for c in 'az':
            with self.assertRaises(ValueError):
                p.reveal(c)

    def test_any_order(self):
        rng=np.random.default_rng(24)
        for r in cases:
            p=Predictor(r['left'],r['right'],r['labels'])
            left=set(r['deal'])
            for c in rng.permutation(r['deal']):
                d=p.forecast()
                self.assertEqual(set(d),left)
                self.assertAlmostEqual(sum(d.values()),1)
                self.assertGreater(min(d.values()),0)
                p.reveal(c)
                left.remove(c)

    def test_prefix(self):
        r=cases[3]
        a=score(r,r['labels'])
        b=score(dict(r,deal=r['deal'][:8]+r['deal'][8:][::-1]),r['labels'])
        self.assertEqual(a[:8],b[:8])
        self.assertEqual(a[8]['pick'],b[8]['pick'])

    def test_recovery(self):
        r=cases[2]
        p=Predictor(r['left'],r['right'],r['labels'])
        for c in r['deal']:
            p.reveal(c)
        self.assertEqual(p.exceptions,[(1,'JH',5)])

    def test_neutral(self):
        for r in cases:
            self.assertEqual(score(r),score(r,[0]*10))
    def test_grid(self):
        x=np.zeros((60,512,910),dtype='u1')
        for i in (6,12,20,37,49):
            x[i,350:400,250:325]=200
        x[27,260:335,540:610]=175
        self.assertEqual(extract_features(x)['labels'],[0,0,1,0,0,0])
        self.assertEqual(extract_features(x[:,:,::-1])['labels'],[1,1,0,1,1,1])

    def test_flat(self):
        self.assertEqual(extract_features(np.zeros((60,512,910),dtype='u1'))['events'],[])

    def test_ties(self):
        x=np.zeros((60,512,910),dtype='u1')
        x[8,320:400,260:310]=200
        self.assertEqual(extract_features(x+x[:,:,::-1])['labels'],[2,2])

    def test_alignment(self):
        a=Alignment([0,1],1,1,q=.9,miss=.2,double=0,noise=.1)
        self.assertAlmostEqual(a.z[1,1,0],.209223,6)
        self.assertAlmostEqual(a.next(),.5494/.574,6)

    def test_headline(self):
        for m,h,b in [('counts',82,.985123),('run',105,.861806),('legacy',107,.848261),
                      ('moving',104,.846374),('labels',105,.845806)]:
            rows=[d for i in (0,1,3) for d in evaluate(cases[i],m)]
            self.assertEqual(len(rows),153)
            self.assertEqual(sum(x['credit'] for x in rows),h)
            self.assertAlmostEqual(np.mean([d['bits'] for d in rows]),b,6)

    def test_guard(self):
        with self.assertRaises(ValueError):
            Predictor(['AS'],['AS'])
        with self.assertRaises(ValueError):
            extract_features(np.zeros((2,512,910)))

if __name__ == '__main__':
    if sys.argv[1:] == ['test']:
        unittest.main(argv=[sys.argv[0]])
    elif sys.argv[1:] in ([], ['bench']):
        benchmark()
    else:
        cli()
