<script lang="ts">
  import { onMount } from "svelte";
  import { mannequin, standardBody } from "$lib/turntable/mannequin";
  import { fitSkeleton } from "$lib/turntable/pose";
  import { reconstruct } from "$lib/turntable/volume";
  import { render } from "$lib/turntable/render";
  import { putPixels } from "$lib/turntable/preview";
  let sky: HTMLCanvasElement;
  let hero: HTMLCanvasElement;

  // A small pixel landscape at the same scale as the live character.
  function landscape() {
    const ctx=sky.getContext("2d")!;
    let seed=138;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    function rect(x:number,y:number,w:number,h:number,ink:string) {
      ctx.fillStyle=ink;
      ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
    }
    const sunset=ctx.createLinearGradient(0,0,0,86);
    sunset.addColorStop(0,"#312e65");
    sunset.addColorStop(.39,"#775daa");
    sunset.addColorStop(.73,"#ed899c");
    sunset.addColorStop(1,"#ffc28c");
    ctx.fillStyle=sunset;
    ctx.fillRect(0,0,320,112);
    for(let i=0;i<75;i++) {
      const x=random()*320,y=2+random()*36;
      rect(x,y,1,1,"#fff1da99");
      if(i%10===0){ rect(x-1,y,3,1,"#fbe0bf80");rect(x,y-1,1,3,"#fbe0bf80"); }
    }
    for(let y=-18; y<=18; y++) {
      const r=Math.round(Math.sqrt(340-y*y));
      rect(202-r,51+y,r*2,1,y<4?"#ffedb9":"#ffcf97");
    }
    for(let i=0;i<28;i++) {
      const x=random()*320,y=25+random()*39;
      rect(x,y,6+random()*23,1,"#ffb6ab88");
      if(i%3===0) rect(x+3,y-1,8,1,"#ffb6ab66");
    }
    for(let layer=0;layer<3;layer++){
      let noise=0;
      for(let x=0;x<320;x++) {
        noise=noise*.89+random()*2.6-1.3;
        const y=66+layer*10+Math.sin(x*.066+layer*2)*8-Math.abs(Math.cos(x*.122+layer))*7+noise;
        rect(x,y,1,65,["#955b8c","#534775","#33345b"][layer]);
        if(layer===2 && x%3===0) {
          const h=Math.floor(random()*10);
          for(let j=0;j<h;j++)rect(x-j/5,y-h+j,1+j/3,1,"#33345b");
        }
      }
    }
    for(let i=0;i<24;i++){
      const x=100+random()*220;
      const h=6+Math.round(34*Math.pow(Math.min(1,Math.abs(x-237)/73),2)*random());
      for(let j=0;j<h;j++) {
        const w=Math.floor(j*.16*(.6+random()*.4));
        rect(x-w,96-h+j,w*2+1,1,"#1c2941");
      }
    }
    rect(0,96,320,16,"#162033");
    for(let x=0;x<320;x++){
      const y=94+Math.round(Math.sin(x*.08)*1.2+random()*2);
      rect(x,y,1,5,"#314149");
      rect(x,y,1,1+random(),"#709165");
      if(random()<.16)rect(x,y-2,1,3,"#8fb56b");
      if(random()<.06)rect(x-1,y-3,2,2,"#ffd687");
      rect(x,99+random()*8,1+random()*4,1,random()>.5?"#354257":"#233149");
    }
    rect(221,96,40,2,"#101726aa");
  }
  onMount(()=>{
    landscape();
    const figure=reconstruct(mannequin(standardBody),64,0);
    const fit=fitSkeleton(figure);
    const frames=Array.from({length:12},(_,i)=>render(figure,{motion:"Idle",phase:i/12,yaw:315,tilt:0,fit}).pixels);
    let n=0;
    putPixels(hero,frames[0],64);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer=setInterval(()=>putPixels(hero,frames[++n%frames.length],64),135);
    return ()=>clearInterval(timer);
  });
</script>

<div class="art" aria-hidden="true">
  <canvas bind:this={sky} width="320" height="112"></canvas>
  <canvas class="pip" bind:this={hero}></canvas>
</div>
<style>
  .art { position:absolute; inset:0; overflow:hidden; background:#20243f; }
  canvas { position:absolute; height:100%; width:100%; image-rendering:pixelated; }
  .pip { width:auto; height:82%; top:16%; left:75%; transform:translateX(-50%); }
  .art:after { content:""; position:absolute; inset:0; background:linear-gradient(90deg,#151930fa 0%,#1a1e38da 30%,#27204099 46%,transparent 68%); }
</style>
