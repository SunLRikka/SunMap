'use strict';
// 林瞳阳换装图标的矢量原稿。直接画出 256 格的轮廓，列表和资料库共用同一个 SVG。
// node tools/draw-costume-stickers.js [--check]
const fs = require('node:fs');
const path = require('node:path');
const ink='#28202c', white='#fffaf5', gold='#ffcb5c', silver='#d4d7ec', skin='#fff1da';
function p(d,fill='none',s=ink,w=3){ return '<path d="'+d+'" fill="'+fill+'" stroke="'+s+'" stroke-width="'+w+'"/>'; }
function e(x,y,rx,ry,f,s=ink,w=3){return '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';}
const g=(t,a)=>'<g transform="'+t+'">'+a+'</g>';
const turn=(a,x,y,shape)=>g('rotate('+a+' '+x+' '+y+')',shape);
const reflect=a=>g('translate(256 0) scale(-1 1)',a);
const both=a=>a+reflect(a);
const color=(d,f)=>p(d,f,'none',0);
const glint=(x,y,r,f='#ffe37b')=>g('translate('+x+' '+y+') scale('+r/12+')',p('M0 -14 Q2 -3 11 0 Q3 1 0 14 Q-3 2 -11 0 Q-2 -3 0 -14Z',f,'#805542',1.8));
const cross=(x,y,k=1,f='#f15258')=>g('translate('+x+' '+y+') scale('+k+')',p('M-4 -12H4V-4H12V4H4V12H-4V4H-12V-4H-4Z',f,'#983d49',1.4));
const defs='<defs>'+[
 ['hair','#63506b','#211d2d'],['lock','#43374f','#675372'],['face','#ffd0bb','#fff3df'],
 ['iris','#273280','#34d8fc'],['glass','#50314c','#fe9c31'],['metal','#f5f6fb','#7d839e'],
 ['cap','#988d77','#4b4e46'],['white','#fffdf9','#becade'],['blue','#7dbdf9','#2857b1'],
 ['berry','#e94f55','#832941'],['leaf','#91a16b','#455239'],['leather','#b98458','#654036']
].map(([id,a,b])=>'<linearGradient id="'+id+'" x2="0%" y2="100%"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>').join('')+'</defs>';
// 阴影和白描边只包住外轮廓，避免缩小后内部出现白缝。
function outline(shape){
  return shape.replace(/<(path|ellipse) [^>]+\/>/g,s=>s.includes('fill="none"')?'':s.replace(/fill="[^"]+" stroke="[^"]+" stroke-width="[^"]+"/,'fill="white" stroke="white" stroke-width="12"'));
}
const ear= p('M38 76Q17 52 18 17Q19 10 27 11Q54 11 87 32L73 65Z','url(#hair)',ink,4)
 +p('M42 64Q26 42 26 20Q49 23 76 39L57 56Z','#d1979f','#957780',1.5)
 +color('M39 54L31 35L49 43L45 33L69 46L58 48L62 59L52 55L48 67Z','#ffe3cf');
const ring=p('M33 55C8 74 35 95 49 77L44 69C31 81 22 67 38 60Z','url(#metal)',ink,2.4);
const tail=p('M56 71C-4 88 40 145 14 174L25 169Q26 180 17 191C36 186 54 172 57 145L61 157Q84 82 56 71Z','url(#lock)',ink,4)
 +color('M42 89Q26 94 30 133L36 124L39 137L46 103Z','#83758f');
const baseHair=both(ear)+both(tail)+both(ring)
 +p('M128 19C47 16 30 87 44 141Q44 169 33 185L54 180L47 197Q89 222 126 196Q173 216 204 195L201 184L220 190L213 172Q256 43 149 21Z','url(#hair)',ink,4);
const patch=turn(6,162,126,
 p('M50 108L208 98V105L51 116Z','#e5ceab','#795e51',1.9)+p('M53 158L148 131L151 136L57 163Z','#f8e9cd','#795e51',1.7)
 +p('M139 102Q141 97 146 97H184Q190 97 190 103V146Q190 151 185 151H144Q138 151 138 146Z','#f6e0b9','#644d49',2.7)
 +color('M141 103H187V121L174 111L162 119L147 111L141 115Z','#dfc5a4')
 +'<rect x="144" y="103" width="40" height="42" rx="3" fill="none" stroke="#9d8066" stroke-width="2" stroke-dasharray="5 4"/>');
const bangs=p('M44 144C18 42 91 7 137 22C190 15 228 77 211 141L200 123Q199 151 215 171L196 162L199 173Q178 160 182 121L178 127L166 84Q164 103 171 114Q142 105 135 76L137 110L129 103L128 128Q102 104 101 72Q89 98 68 107Q54 128 61 155L69 166Q44 163 42 128Z','url(#hair)',ink,3.2)
 +color('M50 80Q87 15 146 32Q178 33 199 73Q167 44 139 51L131 41L123 50L114 43L101 53L98 46Q70 57 50 80Z','#6f5c79')
 +color('M60 69L75 57L74 64L90 58L81 69L82 62L69 73L69 68L60 72M112 56L114 66L120 57L130 61L126 50L121 53L118 48L117 54M173 55L180 64L182 59L193 71L182 67L181 70Z','#a892ab')
 +p('M99 72L103 52M135 76L132 58M166 84L159 62M68 107L78 82M196 117Q198 93 191 83M49 119Q51 101 60 87','none','#35273f',1.8)
 +p('M53 111Q46 143 68 172L76 184Q57 183 42 154L47 169L33 160Q44 145 41 119','url(#lock)',ink,2.7)
 +color('M51 127Q49 143 60 157L51 151L54 160Q43 144 51 127','#948098');
const blush=both(e(78,144,15,6,'#ffb0a4','none')+p('M68 146L71 141M75 147L78 142M83 146L86 141','none','#e78380',1.6));
function eye(m){
 if(m==='laugh')return p('M68 128Q88 97 112 125Q86 111 69 132Z',ink,ink,3)+p('M72 124L64 119M75 120L69 113','none',ink,2.7);
 if(m==='blink')return p('M65 116Q84 140 112 117Q96 143 69 129L60 130L68 125Z',ink,ink,2.5);
 const squint=m==='smug'||m==='frown';
 const iris=e(91,120,16,18,'url(#iris)','#392849',2.4)+e(92,116,9,13,'#34316c','none')+p('M80 128Q91 141 102 128Q92 133 80 128Z','#80ffff','none')+e(84,112,5.9,4.7,'white','none')+e(98,123,3.7,3,'white','none')+e(84,130,2,2,'white','none');
 return (squint?g('translate(0 43) scale(1 .67)',e(91,120,23,19,'white','none')+iris):e(91,120,23,19,'white','none')+iris)
 + (squint?p('M60 111L68 112L64 105Q83 113 114 112L116 118L74 118L69 127Z',ink,ink,2)
 :p('M60 103L71 106L67 97L77 101Q103 91 115 112Q96 98 76 111L68 124L67 113Z',ink,ink,2.1))
 +p('M83 139Q91 141 98 138','none','#885f6b',1.7);
}
function mouth(m){
 if(m==='laugh'||m==='happy')return p('M110 149Q125 152 140 147Q140 170 128 170Q115 170 110 149Z','#c55367','#763448',2)+color('M117 161Q126 156 136 161Q127 174 117 161','#ff9fa1')+color('M113 151H121L118 156Z','white');
 if(m==='wow')return e(125,155,7,8,'#f69396','#7b434d',2.6);
 if(m==='smug')return p('M111 154Q125 159 142 146','none','#693c46',2.7)+color('M131 153L137 150L136 155Z','white');
 if(m==='frown')return p('M118 156Q126 149 135 156','none','#693c46',2.6);
 return p('M110 149Q118 158 125 150Q132 158 139 148','none','#713e4c',2.7);
}
function face(m){
 return baseHair+p('M53 91Q55 58 131 54Q212 55 201 125C201 193 62 204 52 133Z','url(#face)',ink,3.5)
 +blush+patch+eye(m)+mouth(m)+bangs;
}
const cap=(f,b)=>p('M44 80Q37 51 57 39Q118 0 185 27Q211 30 216 63L200 84Z',f,ink,4)
 +color('M52 56Q120 20 201 40Q145 3 69 36Z','#fff3db55')
 +p('M46 67Q122 47 209 65L207 82Q143 75 42 90Z',b)
 +p('M44 79Q126 58 194 78C177 101 115 83 55 96Q24 99 44 79Z','#41384a')
 +p('M47 83Q113 66 176 79','none','#9b8994',2.7)+e(123,55,14,14,gold)+glint(123,55,9,white);
const goggles=both(turn(-5,93,65,p('M54 48L123 48V74Q111 89 72 85L57 77Z','url(#metal)',ink,3.5)
 +p('M61 54H116L114 70Q105 81 75 78L65 73Z','url(#glass)')
 +color('M71 56L80 55L92 77H84ZM87 56H90L102 75H98Z','#ffeaad')))
 +p('M121 58H135V69H121Z','#434455');
const fur=(d,f='#f0dac5')=>p(d,f,ink,3);
const ushanka=both(p('M32 81Q30 28 79 28L67 142L62 148L62 159L48 151L42 155L34 146L29 148L29 118Z','url(#leather)'))
 +p('M45 62Q58 13 115 17Q183 9 208 65Z','url(#leather)')
 +fur('M44 74L41 62L47 60L46 50L53 53L58 43L74 44L82 36L88 38Q118 25 140 32L151 29L160 36L175 33L179 42L195 40L198 46L208 46L205 57L214 62L211 73L215 83L207 91L208 99L198 96L190 101L179 93L161 94L157 90L139 93L133 87L121 91L95 87L89 94L78 90L61 97L57 93L43 99L45 87L38 82Z')
 +p('M53 80L62 67L72 72L91 62M153 53L171 59L175 54L188 61','none','#cea586',3);
const coat=(c,a)=>p('M51 231Q53 181 89 162L165 160Q205 173 212 230Q135 244 51 231Z',c,ink,4)
 +p('M83 172L115 221L122 228L102 229L77 205L83 194L69 191ZM172 172L150 222L136 232L155 230L184 205L178 193L192 189Z',a)
 +p('M128 180V233','none',ink,3)+e(136,214,3,3,gold,ink,1.6)+e(136,227,3,3,gold,ink,1.6);
const scarf=(f,a)=>p('M66 156Q109 184 193 157Q210 185 199 201L143 213L72 203Q50 180 66 156Z',f,ink,3.5)
 +p('M78 173Q157 202 195 183M87 190L146 209','none',a,4)
 +p('M112 178L109 198M167 178L162 205M95 177L94 191','none',a,2.5);
const paw=(x,y,angle,c)=>g('translate('+x+' '+y+') rotate('+angle+')',
 p('M-26 31Q-33 17 -19 -4L18 -3Q29 13 27 31Q3 43 -26 31Z',c,ink,3.5)
 +p('M-20 14Q0 6 21 14L19 3L-18 0Z','#706075')
 +p('M-17 5Q-24 -1 -18 -9Q-18 -18 -10 -17Q-6 -25 1 -20Q9 -22 13 -17Q23 -16 21 -6Q23 4 12 8L-8 10Z',skin,ink,3.2)
 +p('M-10 -16L-9 -8M1 -19V-9M12 -16L11 -8','none','#c5847e',1.7));
const heart=(x,y)=>g('translate('+x+' '+y+') rotate(14)',p('M0 17C-39 -7 -9 -25 0 -10C12 -28 35 -4 0 17Z','#ff7089','#9b3454',2.5)+e(-7,-7,3,2,white,'none'));

const whiteCoat='url(#white)', berry='url(#berry)', blue='url(#blue)', leather='url(#leather)', green='url(#leaf)', grey='url(#cap)', metal='url(#metal)';
const navy='#32334e', black='#363041', tan='#d6ae84', crimson='#b53143';
const bolt=both(p('M70 190L88 185L75 211L57 214Z',gold)+p('M70 193L65 205','none','#936043',2));
const surprise=g('translate(8 92) rotate(-16)',p('M2 0L22 15L18 22L-1 13ZM-5 27L16 28L15 34L-6 38Z',gold,'#774438',2.4));
const shine=glint(224,108,16)+glint(237,86,8,white);
const sweat=p('M26 97Q5 119 18 127Q42 136 26 97Z','#6bd9f7','#28365f',2.6)+e(21,119,3,4,white,'none');
const hood=(c,a)=>p('M18 165Q5 130 44 66C67 34 102 5 133 11C172 17 228 62 237 143L208 178L200 169L209 128Q193 75 125 43Q57 68 42 130L53 176Z',c,ink,4)
 +p('M36 138Q46 77 124 36Q206 73 216 137','none',a,5)
 +p('M33 100L56 68L90 46L99 30L120 35L147 29L161 45L185 55L193 72L212 85L221 118','none',a,1.8);
const headset=both(p('M36 127Q25 37 104 22L108 31Q41 47 46 113Z',black,ink,3.4)
 +p('M50 99Q11 88 12 126Q10 166 50 153Z',metal)
 +p('M48 97H37Q30 98 30 113V144Q30 157 46 156L54 151V107Z',black)
 +p('M20 116V136','none','#696573',4));
const headphones=headset+p('M221 140Q217 173 160 161','none',ink,7)+p('M221 140Q217 173 160 161','none','#79778a',3)+e(152,160,14,7,black);
const tie=(c)=>p('M114 183L128 193L141 184L136 203L145 228L127 237L112 224L120 203Z',c);
const robes=(c,b)=>p('M18 226Q21 170 80 174Q128 194 182 171Q228 174 234 226Q134 239 18 226Z',c,ink,4)
 +both(p('M31 214Q54 181 121 190L126 201L80 229L85 216L45 228L72 200Z',c)+p('M32 220Q66 184 128 196','none',b,3.3))
 +e(128,198,14,14,gold)+glint(128,198,8,white);
const figs=[];
function icon(slug,tilt,mood,c,trim,head,front,back='',boss=false){
 const body=back+coat(c,trim)+turn(tilt,128,121,face(mood)+head)+front;
 figs.push([slug,boss,body]);
}
// 装甲车驾驶员把双手搭在方向盘上。
const wheel=e(128,225,77,41,black,ink,4)+e(128,230,63,32,'#69535a')
 +p('M54 219Q129 195 204 219V231L145 237L140 244H116L112 237L54 229Z',metal)
 +e(128,224,20,16,black)+e(128,224,12,9,grey)
 +p('M77 199Q128 176 179 199','none','#86717d',3.3);
icon('btr-driver',-4,'laugh',leather,tan,goggles+headset,
 g('translate(0 19) scale(1 .89)',wheel)+both(paw(63,204,19,leather))+reflect(surprise));
const coin=e(61,184,43,43,'#b16125',ink,3.7)+e(58,180,40,40,gold,'#813c21',2.3)
 +e(58,180,33,33,'#ffec7c','#d98e31',3)
 +p('M49 202V159H63C85 159 85 182 64 182H41M41 191H66','none','#a85923',6.5);
icon('fence',4,'smug',black,grey,hood(black,'#e6b976'),robes(black,tan)+coin+paw(66,211,-13,black)+glint(28,149,15,white)+shine);
const twig=p('M19 204Q65 183 91 143','none','#392f36',5)
 +p('M57 181Q19 188 16 151Q45 143 57 181ZM61 177Q96 157 111 187Q70 205 61 177ZM64 172Q42 142 68 126Q83 142 64 172Z',green)
 +p('M58 180L28 160M62 177L98 186M65 165L67 141','none','#d4d878',2.3)
 +e(49,185,9,9,berry)+e(68,190,8,8,berry)+e(45,181,2,2,white,'none');
icon('jaeger',-6,'blink',leather,tan,ushanka,scarf(green,'#949659')+twig+paw(42,204,-15,leather)+paw(180,212,10,leather)+glint(223,129,12));
const lantern=p('M172 167Q200 77 230 167','none',ink,6)+p('M172 167Q200 77 230 167','none',gold,2.2)
 +p('M166 173H233L226 227H173Z','#fff7a2',ink,4)
 +p('M190 169L184 228M209 169L216 228','none','#e69326',3)
 +p('M162 177L182 151L215 150L238 177ZM169 223H231L236 235H164Z',leather,ink,3.3)
 +p('M176 171L188 156H201L198 170Z',gold,'none')+glint(197,197,15,white);
icon('lightkeeper',-4,'wow',navy,gold,hood(navy,gold),robes(navy,gold)+paw(181,150,-26,navy)+lantern+glint(235,138,8)+glint(27,123,13));
const spanner=turn(24,187,183,p('M176 225L177 166Q143 147 172 114L178 139L193 140L198 131L195 110Q225 124 208 156L198 165L198 226Q187 243 176 225Z',metal,ink,4)
 +p('M185 166L187 214M165 141L175 151L196 150','none',white,3));
icon('mechanic',-7,'happy',grey,leather,goggles,
 both(p('M71 181L82 184L96 233L76 232Z',leather)+e(83,211,5,5,silver,ink,1.6))+spanner+paw(181,203,21,grey)+glint(229,89,14)+surprise);
const glasses=both(p('M57 109Q86 104 118 111L115 136Q111 146 77 145Q61 143 60 124Z','#ffffff24',navy,3.3)
 +color('M71 111L78 110L94 141L87 141ZM82 111L85 111L101 141H98Z','#ffffff88'))
 +p('M119 117Q128 113 137 117','none',ink,4);
const folder=turn(12,194,194,p('M150 153H185L194 161H239V237H150Z',tan,ink,3.7)
 +p('M155 160H233V220H155Z',white)+p('M145 170H240V238H145Z',leather)
 +p('M156 179H210V194H156Z',white)+p('M163 185H195','none','#90665a',3));
icon('mr-kerman',3,'frown',navy,whiteCoat,glasses,tie(blue)+folder+paw(180,216,17,navy)+paw(49,163,-31,navy)+glint(40,103,12,white));
const beret=turn(-9,128,50,p('M40 76Q40 20 111 15Q190 7 222 42Q237 69 194 79Q134 66 48 92Z',blue,ink,4)
 +p('M45 80Q101 53 197 69L192 80Q121 65 49 93Z',navy)
 +p('M64 55Q107 13 180 30','none','#a8e3ff',4)
 +e(164,48,16,16,whiteCoat,navy,2.5)+glint(164,48,10,blue));
const peace=p('M40 193L20 146Q15 130 31 132L53 164L62 126Q71 118 78 132L73 168Q93 168 82 189L67 209Z',skin,ink,3.4)
 +p('M73 168Q55 169 67 184L78 184M34 171Q56 159 63 180L50 187','none','#86564e',2.5)
 +p('M32 198L77 193L87 224L41 236Z',blue,ink,3.7);
icon('peacekeeper',6,'happy',blue,navy,beret,tie(navy)+bolt+peace+shine);
const mag=turn(-16,63,181,p('M30 144H85Q82 185 107 218L65 240Q28 201 30 144Z',black,ink,3.8)
 +p('M30 145H83V158H30Z',grey)
 +p('M44 166Q46 196 71 225M57 165Q64 201 80 219M70 166Q77 194 90 214','none','#8e8084',3));
icon('prapor',-4,'frown',green,grey,cap(green,crimson),bolt+mag+paw(51,205,-14,green)+surprise);

// 通讯、服装与竞技场。
const radio=turn(-6,49,173,p('M22 145L18 71Q23 59 30 70L33 149ZM65 153L62 131H78V155Z',navy)
 +p('M18 145H81L79 226H16Z',black,ink,4)+p('M28 156L73 156V175H28Z','#8ed8b3')
 +p('M34 170L37 163L41 170L45 159L52 171L56 162L61 170','none','#235763',2)
 +p('M27 184H65M27 192H65M27 200H56','none','#7c767c',4));
icon('radio-station',4,'wow',grey,black,headphones,
 radio+paw(44,207,-12,grey)+paw(214,155,22,grey)+reflect(surprise));
const tape=turn(-16,162,214,p('M98 203Q136 188 188 201C201 188 231 198 221 215L221 232Q200 248 180 220Q126 208 98 225Z',gold)
 +Array.from({length:8},(_,i)=>p('M'+(105+i*10)+' '+Math.round(201-6*Math.sin(i*.4))+'v'+(i%2?6:11),'none',ink,2.2)).join('')
 +e(201,206,20,10,gold)+e(201,206,10,5,leather,ink,2));
const plaid=scarf(berry,'#5a2335')+p('M85 163L82 197M127 172L125 210M181 169L178 205M64 173Q120 206 197 173','none','#fbb581',2)
 +p('M64 187Q131 221 200 187','none','#59203b',4);
const pin=turn(-26,62,66,p('M37 54H97V78H37Z',berry)+p('M41 62H92M46 72H83','none','#ffc369',2.6)
 +p('M36 51H95V56H36ZM36 77H95V82H36Z',tan)+p('M49 72L71 45','none',silver,3)+e(72,43,6,6,crimson));
icon('ragman',-4,'laugh',black,berry,pin,plaid+tape+paw(67,208,7,black)+paw(197,211,22,black)+heart(219,112));
const whistle=turn(17,155,167,p('M120 151H153L164 146Q190 142 190 169Q188 191 166 190Q150 189 147 169H120Z',metal)
 +p('M129 155H145V163H128Z',black)+e(169,167,14,14,grey)+e(166,164,8,7,metal));
const stripes=both(p('M75 176L84 183L78 232L67 231ZM95 180L105 184L106 235L94 233ZM118 185H127V235H118Z',ink,'none'));
icon('ref',-3,'frown',whiteCoat,white, '',
 stripes+p('M76 176Q98 219 125 225L173 184M185 178L169 197','none',crimson,6)+whistle+paw(179,202,14,whiteCoat)+reflect(surprise)+glint(195,139,11));
const visor=p('M34 73Q35 39 59 35L118 31Q146 26 209 37Q226 39 219 72L213 88Q204 104 153 88L126 75L107 89Q49 109 34 73Z',berry,ink,4)
 +p('M46 67L49 48Q85 34 174 42L209 47Q221 90 180 87L128 66Q110 65 96 80Q42 100 46 67Z','url(#glass)')
 +color('M63 46L77 44L100 76L83 85ZM89 43L94 43L111 67L104 72ZM154 42L172 43L201 81L185 85Z','#fff2ab')
 +p('M58 57Q92 41 187 52','none','#ffd480',2);
icon('skier',5,'smug',navy,grey,visor,
 both(paw(102,208,-44,black)+p('M69 214L84 230M61 221L76 235','none',white,4))+shine+glint(47,66,13,white));
const bag=both(p('M54 147Q4 138 9 207L13 225L72 227L88 179Z','#e6972d',ink,4)
 +p('M11 175H57L56 217H12ZM22 154H39V178H22Z',gold)
 +p('M13 186H54M25 186V196','none','#85472e',3.4));
const straps=both(p('M57 173L79 171Q107 207 102 234L81 233Q76 199 57 173Z',gold)
 +p('M73 182L87 208','none','#ad682e',4)+paw(81,200,-16,blue));
const bandage=turn(-12,111,62,p('M41 63Q125 32 203 60L198 83Q122 57 41 85Z',gold,ink,3.3)
 +p('M45 76Q102 53 182 69','none','#ca6b28',2.8)
 +p('M183 48L208 24L210 47L235 39L214 64L235 79L212 84L191 70Z',gold));
icon('survivor',-3,'happy',blue,white,bandage,straps+sweat+shine,bag);
const collar=both(p('M50 147L101 167L126 217L101 205L93 214L67 197Z',berry)
 +p('M67 160L94 179L105 193','none','#ff8757',2.8));
const badge=p('M169 191H208L205 218L188 230L170 217Z',navy,gold,2.5)
 +p('M176 206L188 214L201 202M176 198L188 206L200 195','none',gold,3.2);
const fist=paw(108,198,-47,black).replace(skin,'#575264').replace('#c5847e','#2a2434');
icon('taran',-6,'smug',black,berry,'',collar+badge+fist+glint(219,106,13)+glint(206,123,6,white));
const nurse=p('M50 39Q113 -3 206 37L178 81Q128 61 69 81Z',whiteCoat,ink,4)
 +p('M74 68Q126 51 183 67','none','#edacac',3.7)+cross(128,43,1.65);
const stethoscope=p('M85 182Q61 221 98 220C125 219 117 191 128 201Q141 224 165 205L169 183','none',ink,7)
 +p('M85 182Q61 221 98 220C125 219 117 191 128 201Q141 224 165 205L169 183','none','#5e748f',3)+e(98,220,11,11,metal)+e(98,220,5,5,navy);
const syringe=turn(26,198,175,p('M194 128V111L199 92L201 114V129Z',silver,ink,2.5)
 +p('M190 148V123H204V148ZM189 199H205V232H189Z',metal)
 +p('M178 139H216V194H224V202H171V194H178Z',whiteCoat)
 +p('M182 147H212V192H182Z','#61dfde','#4483a2',2)
 +p('M184 154H199M184 164H193M184 174H199','none',navy,2.7)
 +p('M175 225H219V235H175Z',metal));
icon('therapist',-4,'laugh',whiteCoat,blue,nurse,stethoscope+syringe+paw(184,204,18,whiteCoat)+heart(33,118)+glint(184,129,11));
const tassels=both(p('M65 175L37 188L42 217L85 198L84 179Z',gold)
 +p('M53 191L56 211M62 189L67 206M72 184L77 201','none','#995438',2.9)
 +p('M38 183L73 168L84 181L38 198Z',gold)+glint(59,182,8,white));
const salute=turn(17,204,143,p('M180 94L225 106Q236 110 237 127L233 151L208 155L204 131L175 112Q170 101 180 94Z',skin,ink,3)
 +p('M182 102L220 117M178 107L209 122','none','#c5847e',2.4)
 +p('M197 140H241L234 215L186 221L181 196Z',navy,ink,3.7)
 +p('M196 150L237 154M195 160L237 164','none',gold,4.3));
icon('voevoda',2,'',navy,grey,cap(navy,gold),tie(whiteCoat)+tassels+salute+glint(34,113,14));

// 三名首领。瞄准镜的反光、烟斗和红色观察窗要在地图小图例里也能分清。
const scope=turn(-11,118,211,p('M33 201H241V218H214L187 227L110 225L86 213L62 235L26 227Z',black,ink,3.8)
 +p('M111 175H126V159H145V175H179L191 167H222V197H190L179 191H111V194H89V170H111Z',grey)
 +p('M114 176H121V200H114ZM166 176H173V200H166ZM201 167H217V197H201Z',black)
 +e(218,182,11,15,'url(#iris)')+e(222,177,3,5,white,'none')
 +p('M170 211H225M51 207H82M143 209H161','none','#897879',3));
const leaves=both(p('M14 149L35 129L27 127L44 109L40 86L26 101L22 89L17 121L13 121Z',green)
 +p('M12 95L42 78L37 72L57 69L62 46L44 54L39 45L32 65L26 59Z','#cfab73')
 +p('M52 65L85 49L81 43L96 45L107 16L81 25L84 18L65 26L67 36Z',green));
icon('birdeye',-2,'frown',green,grey,hood(grey,tan)+leaves,scarf(green,'#81704b')+scope+paw(86,211,18,green)+paw(173,206,-7,green)+glint(237,146,12,white),'',true);
const smoke=p('M30 131C1 115 32 108 18 92C-2 69 20 62 18 46C42 61 23 77 42 89C59 108 31 110 30 131Z','#e2ecf7','#585975',2.7)
 +p('M29 116C49 93 12 96 21 72','none',white,3);
const pipe=p('M120 149Q56 169 49 135L18 135Q20 197 79 172L122 156Z',leather,ink,4)+e(34,135,22,8,gold,ink,3)
 +e(34,134,14,4,black,ink,2)+p('M110 155L91 161','none',ink,5)+smoke;
const pirate=p('M39 59Q97 16 208 51L202 87Q112 56 45 91Z',berry,ink,4)
 +p('M48 77Q128 43 204 72','none','#ff8b74',3)
 +p('M205 54L242 43L226 71L246 109L209 86Z',berry)
 +e(209,68,13,16,berry)
 +p('M116 56Q110 35 132 35Q149 35 143 55L138 58V67H122V58Z',white)
 +e(125,50,3,4,ink,ink,1)+e(136,50,3,4,ink,ink,1);
const belt=turn(-9,147,205,Array.from({length:6},(_,i)=>g('translate('+(66+22*i)+' 190)',p('M0 8Q0 -6 18 4V40H0Z',leather)+p('M0 10H18V30H0Z',gold)+p('M5 14V27','none','#fff6a5',3))).join(''));
icon('big-pipe',5,'smug',grey,green,pirate,pipe+belt+paw(47,200,12,grey)+paw(209,204,8,grey),'',true);
const mask=p('M35 104L41 61Q77 -2 162 16Q218 25 221 89L217 104Z',black,ink,4)
 +p('M96 23Q81 41 83 82M116 18Q105 44 106 82M137 17Q126 45 128 86','none','#c2bfd4',9)
 +p('M31 83Q126 53 227 82L219 109L170 120H71L32 110Z',grey,ink,4)
 +p('M43 89Q121 61 213 87L211 98L47 103Z',black)
 +p('M36 108L57 101Q128 92 204 101L221 107L211 169L146 189L75 174L41 160Z',black,ink,4)
 +p('M53 111L202 107L195 135L53 140Z','#3b1426',ink,3)
 +p('M62 118L116 125L99 133L75 129ZM190 115L148 124L171 130L185 125Z','#fc384e','#ffa868',2)
 +glint(88,125,10,white)+glint(174,124,6,white)
 +Array.from({length:8},(_,i)=>p('M'+(93+10*i)+' 149l1 17','none','#12131e',5)).join('')
 +both(e(51,95,4,4,silver,ink,1.6)+e(56,150,4,4,silver,ink,1.6));
const fury=p('M209 41Q229 45 227 25M238 23Q235 44 249 44M207 50Q227 49 224 67M235 65Q232 51 247 53','none','white',9)+p('M209 41Q229 45 227 25M238 23Q235 44 249 44M207 50Q227 49 224 67M235 65Q232 51 247 53','none','#ff4546',5);
icon('vengeful-killa',-6,'frown',black,berry,mask,
 both(paw(81,198,-29,black).replace(skin,'#625762').replace('#c5847e',ink)+p('M66 207L54 227M76 211L63 233M85 215L73 238','none','#d4cad8',4))+fury,'',true);

const check=process.argv.includes('--check');
for(const [slug,boss,body] of figs){
 const file=path.join(__dirname,'..','data',boss?'icons':'trader-portraits','cos_'+slug+'.svg');
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="-9 -9 274 274">'+defs
  +'<g stroke-linejoin="round" stroke-linecap="round">'+outline(body)+body+'</g></svg>\n';
 if(check){
  if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==svg)throw new Error('请重新生成 '+file);
 }else fs.writeFileSync(file,svg);
}
console.log('换装原稿校验完成，共 '+figs.length+' 张');
