/**
 * Which of the ScoreRelay Pro's two USB-C ports to use: a drawing of its cable
 * side with an arrow at the right port, and a sentence saying the same. The
 * ports have no marking on the case. The ScoreRelay portal, mobile app and OBS
 * plugin show the same drawing and words.
 *
 * Runs in the browser (window.ProUsb) and in Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ProUsb = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The ScoreRelay Pro's two USB-C ports. Facing the cable side with the lid up, left to right: Ethernet, USB-C #1,
  // USB-C #2, port D (the 9-pin port). #1 is only for a Fair-Play MP-80; a computer goes into #2.
  const PRO_USB={
    1:{name:'USB-C port #1',where:'the one next to the Ethernet port',cable:"the MP-80's USB cable",not:'It will not work in port #2.',other:2},
    2:{name:'USB-C port #2',where:'the one next to port D (the 9-pin port)',cable:'the cable from the computer',not:'Port #1 is only for a Fair-Play MP-80.',other:1}
  };
  // Which port, where it is, and why not the other one. anyDevice: the page does not know it is talking to a Pro.
  function proUsbText(n,anyDevice){
    const p=PRO_USB[n];
    return (anyDevice?'On a ScoreRelay Pro, plug ':'Plug ')+p.cable+' into <strong>'+p.name+'</strong>, '+p.where+'. '+p.not;
  }
  // The Pro's cable side drawn to scale (3 units per mm), with an
  // arrow at USB-C port n. The other USB-C port is faded.
  function proUsbSvg(n){
    const X={1:116.2,2:158.1},x=X[n],p=PRO_USB[n];
    const t=(tx,ty,s,size,fill)=>'<text x="'+tx+'" y="'+ty+'" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-weight="700" font-size="'+size+'" fill="'+fill+'">'+s+'</text>';
    const usb=(k)=>{
      const on=k===n,c=X[k];
      return '<g'+(on?'':' opacity="0.4"')+'>'
        +(on?'<rect x="'+(c-22)+'" y="79" width="44" height="29" rx="14.5" fill="#ffc233"/>':'')
        +'<rect x="'+(c-18)+'" y="83.3" width="36" height="20.4" rx="10.2" fill="#15181d"/>'
        +'<rect x="'+(c-13.5)+'" y="88.3" width="27" height="10.4" rx="5.2" fill="#15181d" stroke="#cfd6de" stroke-width="1.6"/>'
        +'<rect x="'+(c-9)+'" y="92.2" width="18" height="2.6" rx="1.3" fill="#cfd6de"/>'
        +t(c,119,'#'+k,11,on?'#ffc233':'#e8ebef')+'</g>';
    };
    return '<svg class="pro-usb-svg" viewBox="0 0 308 126" width="308" height="126" role="img" aria-label="Cable side of the ScoreRelay Pro, lid up, left to right: Ethernet, USB-C #1, USB-C #2, port D. The arrow points at '+p.name+', '+p.where+'." style="display:block;max-width:100%;height:auto">'
      +'<rect x="0.5" y="38" width="307" height="86" rx="7" fill="#3a3f47"/><path d="M0 81.4H308" stroke="#2a2e35" stroke-width="1.2"/>'
      +'<rect x="27.5" y="58" width="51.6" height="44" rx="2" fill="#aab2bb"/><path d="M35 97V69h8v-5h20.6v5h8v28z" fill="#15181d"/>'+t(53.3,119,'Ethernet',11,'#e8ebef')
      +'<rect x="181.8" y="63" width="92.7" height="37.5" rx="2" fill="#aab2bb"/><path d="M203 67.5h50.4l-5 28.5h-40.4z" fill="#15181d"/><circle cx="191.5" cy="81.7" r="4.5" fill="#6d7681"/><circle cx="264.8" cy="81.7" r="4.5" fill="#6d7681"/>'
      +'<path d="M211 76h.1M219.6 76h.1M228.2 76h.1M236.8 76h.1M245.4 76h.1M215.3 87h.1M223.9 87h.1M232.5 87h.1M241.1 87h.1" stroke="#e0b84a" stroke-width="4" stroke-linecap="round"/>'+t(228.2,119,'Port D',11,'#e8ebef')
      +usb(p.other)+usb(n)
      +'<path d="M'+x+' 22V66" stroke="#ffc233" stroke-width="5"/><path d="M'+(x-9)+' 62h18l-9 14z" fill="#ffc233"/>'
      +'<rect x="'+(x-46)+'" y="1" width="92" height="25" rx="12.5" fill="#ffc233"/>'+t(x,18.4,'USB-C #'+n,14,'#15181d')
      +'</svg>';
  }

  /** The drawing and its sentence, for an element's innerHTML. */
  function proUsbHtml(n, anyDevice) {
    return proUsbSvg(n) + '<span>' + proUsbText(n, anyDevice) + '</span>';
  }

  /** What a port in the list may be, or ''. `p` is one entry of /api/usb/ports. */
  function portGuess(p) {
    if (p && p.likelyPro) return 'could be a ScoreRelay Pro, USB-C port #2';
    if (p && p.likelyReceiver) return 'likely a wireless receiver';
    return '';
  }

  /** Shown when the picked port is what a Pro's other USB-C port looks like, else ''. */
  function wrongPortHint(p) {
    return p && p.likelyReceiver
      ? 'If this is a ScoreRelay Pro, the cable is in USB-C port #1. Move it to USB-C port #2, then click Refresh ports. A wireless receiver is fine here.'
      : '';
  }

  return { PRO_USB, proUsbText, proUsbSvg, proUsbHtml, portGuess, wrongPortHint };
});
