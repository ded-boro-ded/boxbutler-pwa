/**
 * Иллюстрация Dongfeng Box видом сверху.
 * Белый салон с ромбовой прострочкой, чёрные сиденья, 12,8″ экран,
 * светлый кузов, чёрная полоса фар и «улыбка» решётки — по пресс-фото.
 */

const W = 400;
const H = 520;

function vars(p) {
  return Object.entries(p)
    .map(([k, v]) => `--${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}:${v}`)
    .join(";");
}

function defs() {
  const bodyPath =
    "M200 12 C252 12 296 18 314 38 C330 56 338 88 340 120 C346 145 348 175 344 205 C338 245 336 275 336 305 C336 340 342 372 346 402 C348 436 342 470 316 490 C290 512 246 520 200 520 C154 520 110 512 84 490 C58 470 52 436 54 402 C58 372 64 340 64 305 C64 275 62 245 56 205 C52 175 54 145 60 120 C62 88 70 56 86 38 C104 18 148 12 200 12 Z";
  return `
  <defs>
    <linearGradient id="bxBody" x1="0" y1="0" x2=".9" y2="1">
      <stop offset="0" stop-color="var(--body-hi)"/>
      <stop offset=".42" stop-color="var(--body)"/>
      <stop offset="1" stop-color="var(--body-low)"/>
    </linearGradient>
    <linearGradient id="bxGlass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--glass-a)"/>
      <stop offset="1" stop-color="var(--glass-b)"/>
    </linearGradient>
    <linearGradient id="bxDash" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--dash)"/>
      <stop offset="1" stop-color="var(--door)"/>
    </linearGradient>
    <linearGradient id="bxScreen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1b2431"/>
      <stop offset="1" stop-color="#05070a"/>
    </linearGradient>
    <linearGradient id="bxSideGlass" x1="0" y1="0" x2="1" y2=".2">
      <stop offset="0" stop-color="#16222d"/>
      <stop offset=".45" stop-color="#0c141c"/>
      <stop offset="1" stop-color="#1b2a36"/>
    </linearGradient>
    <linearGradient id="bxRed" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff8b74"/>
      <stop offset="1" stop-color="var(--red)"/>
    </linearGradient>
    <pattern id="bxQuilt" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M0 8 L8 0 L16 8 L8 16 Z" fill="none" stroke="#000" stroke-opacity=".06" stroke-width=".8"/>
      <circle cx="8" cy="8" r=".9" fill="#000" fill-opacity=".05"/>
    </pattern>
    <filter id="bxSoft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="7"/>
    </filter>
    <filter id="bxBlur" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="2.2"/>
    </filter>
    <filter id="bxGrain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="5" result="n"/>
      <feColorMatrix in="n" type="saturate" values="0" result="g"/>
      <feComponentTransfer in="g"><feFuncA type="linear" slope=".16"/></feComponentTransfer>
    </filter>
    <clipPath id="bxClip"><path d="${bodyPath}"/></clipPath>
    <filter id="bxWobble" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="1" seed="9" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </defs>`;
}

function wheels() {
  const wheel = (y) => `
    <g>
      <rect x="48" y="${y}" width="17" height="58" rx="8" fill="#141619" stroke="#08090b" stroke-width=".8"/>
      <path d="M62 ${y} Q72 ${y + 29} 62 ${y + 58}" fill="none" stroke="#0c0e11" stroke-width="3" opacity=".8"/>
      <ellipse cx="56" cy="${y + 29}" rx="3.1" ry="18" fill="var(--silver)" opacity=".55"/>
      <rect x="335" y="${y}" width="17" height="58" rx="8" fill="#141619" stroke="#08090b" stroke-width=".8"/>
      <path d="M338 ${y} Q328 ${y + 29} 338 ${y + 58}" fill="none" stroke="#0c0e11" stroke-width="3" opacity=".8"/>
      <ellipse cx="344" cy="${y + 29}" rx="3.1" ry="18" fill="var(--silver)" opacity=".55"/>
    </g>`;
  return wheel(132) + wheel(388);
}

function body() {
  const d =
    "M200 12 C252 12 296 18 314 38 C330 56 338 88 340 120 C346 145 348 175 344 205 C338 245 336 275 336 305 C336 340 342 372 346 402 C348 436 342 470 316 490 C290 512 246 520 200 520 C154 520 110 512 84 490 C58 470 52 436 54 402 C58 372 64 340 64 305 C64 275 62 245 56 205 C52 175 54 145 60 120 C62 88 70 56 86 38 C104 18 148 12 200 12 Z";
  return `
    <ellipse cx="200" cy="508" rx="152" ry="12" fill="#0b1418" opacity=".26" filter="url(#bxSoft)"/>
    <path d="${d}" fill="url(#bxBody)" stroke="var(--line)" stroke-width="1.2" filter="url(#bxWobble)"/>
    <path d="${d}" fill="none" stroke="#fff" stroke-opacity=".30" stroke-width=".8"/>
    <path d="M76 92 C110 38 290 38 324 92" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.3"/>
    <path d="M68 300 C64 360 70 430 90 470" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="5" filter="url(#bxBlur)"/>
    <path d="M70 130 C66 250 70 390 96 478" fill="none" stroke="#fff" stroke-opacity=".30" stroke-width="5" filter="url(#bxBlur)"/>
    <path d="M336 140 C340 260 336 390 312 478" fill="none" stroke="#0b1418" stroke-opacity=".12" stroke-width="6" filter="url(#bxBlur)"/>
    <ellipse cx="164" cy="56" rx="62" ry="15" fill="#fff" opacity=".18" filter="url(#bxSoft)"/>
    <!-- арки -->
    <!-- ручки дверей -->
    <!-- боковые стёкла: ключевая деталь силуэта -->
    <path d="M64 110 C66 190 66 250 64 298 L80 298 L80 110 Z" fill="#0d1620" opacity=".9" stroke="#20242a" stroke-width=".9"/>
    <path d="M64 304 C62 360 62 420 64 458 L80 458 L80 304 Z" fill="#0d1620" opacity=".9" stroke="#20242a" stroke-width=".9"/>
    <path d="M64 110 C66 190 66 250 64 298 L80 298 L80 110 Z" fill="url(#bxSideGlass)"/>
    <path d="M64 304 C62 360 62 420 64 458 L80 458 L80 304 Z" fill="url(#bxSideGlass)"/>
    <path d="M336 110 C334 190 334 250 336 298 L320 298 L320 110 Z" fill="#0d1620" opacity=".9" stroke="#20242a" stroke-width=".9"/>
    <path d="M336 304 C338 360 338 420 336 458 L320 458 L320 304 Z" fill="#0d1620" opacity=".9" stroke="#20242a" stroke-width=".9"/>
    <path d="M336 110 C334 190 334 250 336 298 L320 298 L320 110 Z" fill="url(#bxSideGlass)"/>
    <path d="M336 304 C338 360 338 420 336 458 L320 458 L320 304 Z" fill="url(#bxSideGlass)"/>
    <path d="M64 299 L80 299 M320 299 L336 299" stroke="#e9e1d5" stroke-width="2.4"/>
    <path d="M66 112 L66 296 M334 112 L334 296" stroke="#fff" stroke-opacity=".22" stroke-width="1"/>

    <!-- арки: только тень и линия крыла -->
    <ellipse cx="52" cy="168" rx="7" ry="30" fill="#0b1418" opacity=".15" filter="url(#bxBlur)"/>
    <ellipse cx="348" cy="168" rx="7" ry="30" fill="#0b1418" opacity=".15" filter="url(#bxBlur)"/>
    <ellipse cx="52" cy="418" rx="7" ry="30" fill="#0b1418" opacity=".15" filter="url(#bxBlur)"/>
    <ellipse cx="348" cy="418" rx="7" ry="30" fill="#0b1418" opacity=".15" filter="url(#bxBlur)"/>
    <path d="M54 136 Q66 168 54 200" fill="none" stroke="#15181b" stroke-opacity=".26" stroke-width="2.4"/>
    <path d="M346 136 Q334 168 346 200" fill="none" stroke="#15181b" stroke-opacity=".26" stroke-width="2.4"/>
    <path d="M54 386 Q66 418 54 450" fill="none" stroke="#15181b" stroke-opacity=".26" stroke-width="2.4"/>
    <path d="M346 386 Q334 418 346 450" fill="none" stroke="#15181b" stroke-opacity=".26" stroke-width="2.4"/>
    <path d="M80 112 L80 458 M320 112 L320 458" fill="none" stroke="#fff" stroke-opacity=".20" stroke-width="1"/>
    <path d="M60 300 Q200 296 340 300" fill="none" stroke="#000" stroke-opacity=".10" stroke-width="1"/>
    <rect x="60" y="248" width="14" height="4" rx="2" fill="var(--roof)" stroke="var(--line)" stroke-width=".5" opacity=".9"/>
    <rect x="326" y="248" width="14" height="4" rx="2" fill="var(--roof)" stroke="var(--line)" stroke-width=".5" opacity=".9"/>
    <rect x="60" y="330" width="14" height="4" rx="2" fill="var(--roof)" stroke="var(--line)" stroke-width=".5" opacity=".9"/>
    <rect x="326" y="330" width="14" height="4" rx="2" fill="var(--roof)" stroke="var(--line)" stroke-width=".5" opacity=".9"/>`;
}

function front() {
  return `
    <!-- нос, решётка, чёрная полоса фар с C-LED -->
    <path d="M140 14 Q200 10 260 14 L256 22 Q200 19 144 22 Z" fill="#101216" stroke="var(--line)" stroke-width=".7"/>
    <path d="M150 16 L150 21 M166 15 L166 21 M182 15 L182 21 M198 14 L198 21 M214 14 L214 21 M230 15 L230 21 M246 15 L246 21" stroke="#3a4148" stroke-width=".8" opacity=".8"/>
    <path d="M146 20 Q142 15 148 12" fill="none" stroke="var(--silver)" stroke-width="2" stroke-linecap="round"/>
    <path d="M254 20 Q258 15 252 12" fill="none" stroke="var(--silver)" stroke-width="2" stroke-linecap="round"/>

    <path d="M108 28 Q200 23 292 28 L292 40 Q200 35 108 40 Z" fill="#121418" stroke="var(--line)" stroke-width=".8"/>
    <path d="M114 29 Q200 24 286 29" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width=".9"/>
    ${[0, 1]
      .map((side) => {
        const x = side ? 292 : 108;
        const dir = side ? -1 : 1;
        return `
        <path d="M${x} 27 Q${x + dir * 26} 25 ${x + dir * 30} 34 Q${x + dir * 26} 41 ${x} 40 Z" fill="#07090d" stroke="#000" stroke-opacity=".5"/>
        <path d="M${x} 30 Q${x + dir * 24} 28 ${x + dir * 28} 34 Q${x + dir * 24} 38 ${x} 37" fill="none" stroke="#d8f3ff" stroke-width="3.6" stroke-linecap="round" opacity=".35" filter="url(#bxBlur)"/>
        <path d="M${x} 30 Q${x + dir * 24} 28 ${x + dir * 28} 34 Q${x + dir * 24} 38 ${x} 37" fill="none" stroke="#f5fdff" stroke-width="1.9" stroke-linecap="round"/>
        <path d="M${x + dir * 4} 34 Q${x + dir * 20} 32 ${x + dir * 25} 34" fill="none" stroke="#95dcff" stroke-width=".9" opacity=".85"/>`;
      })
      .join("")}

    <path d="M96 48 Q200 42 304 48" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1"/>
    <path d="M126 60 Q164 55 200 54" fill="none" stroke="#000" stroke-opacity=".09" stroke-width="1"/>
    <g transform="translate(200 57)">
      <circle r="6.6" fill="none" stroke="var(--silver)" stroke-width=".9"/>
      <path d="M-4 2 Q0 -3.6 4 2" fill="none" stroke="var(--silver)" stroke-width="1.2" stroke-linecap="round"/>
      <circle r="1.4" fill="var(--silver)"/>
    </g>`;
}

function mirrors() {
  const mirror = (x, arm) => `
    <g>
      <rect x="${x}" y="96" width="29" height="14" rx="6.5" fill="var(--roof)" stroke="var(--line)" stroke-width=".9"/>
      <rect x="${x + 4}" y="99" width="21" height="5.5" rx="2.7" fill="#8ea6b1" opacity=".45"/>
      <path d="M${x + (arm > 0 ? 29 : 0)} 102 h${arm}" stroke="var(--line)" stroke-width="2.4"/>
    </g>`;
  return mirror(40, 7) + mirror(331, -7);
}

function windshield() {
  return `
    <path d="M90 68 Q200 58 310 68 L306 100 Q200 92 94 100 Z" fill="url(#bxGlass)" stroke="#20242a" stroke-width="1.8"/>
    <path d="M92 68 Q200 58 308 68 L307 78 Q200 70 93 78 Z" fill="#15171c" opacity=".94"/>
    <path d="M100 84 Q200 75 300 84" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.3"/>
    <path d="M108 92 Q160 87 214 88" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1"/>
    <path d="M90 68 Q200 58 310 68" fill="none" stroke="#f2ece2" stroke-opacity=".65" stroke-width="2"/>`;
}

function cutaway() {
  return `
    <rect x="78" y="96" width="244" height="382" rx="22" fill="var(--roof)" stroke="var(--line)" stroke-width="1.1"/>
    <rect x="84" y="102" width="232" height="370" rx="17" fill="var(--floor)" stroke="#000" stroke-opacity=".35"/>
    <rect x="82" y="100" width="236" height="374" rx="19" fill="none" stroke="#0b0d10" stroke-opacity=".45" stroke-width="2"/>
    <rect x="80" y="98" width="240" height="378" rx="21" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width=".8"/>
    <rect x="81" y="99" width="238" height="376" rx="19" fill="none" stroke="#fff" stroke-opacity=".40" stroke-width="1"/>
    <path d="M86 112 Q86 104 96 103" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.2"/>`;
}

function doors() {
  const door = (x) => `
    <g>
      <rect x="${x}" y="148" width="22" height="70" rx="8" fill="#17191e"/>
      <rect x="${x}" y="210" width="22" height="240" rx="10" fill="var(--door)" stroke="var(--line)" stroke-width=".9"/>
      <rect x="${x}" y="210" width="22" height="240" rx="10" fill="url(#bxQuilt)"/>
      <rect x="${x + 2}" y="238" width="18" height="28" rx="6" fill="#111316" stroke="#fff" stroke-opacity=".10"/>
      <rect x="${x + 2}" y="296" width="18" height="52" rx="7" fill="var(--console2)" stroke="#000" stroke-opacity=".12"/>
      <rect x="${x + 4}" y="301" width="14" height="8" rx="3" fill="#1a1d22"/>
      <circle cx="${x + 11}" cy="384" r="7.5" fill="#101216" stroke="#fff" stroke-opacity=".14"/>
      <circle cx="${x + 11}" cy="384" r="2.2" fill="#8f9ba4" fill-opacity=".55"/>
      <path d="M${x + 4} 158 L${x + 18} 158" stroke="#fff" stroke-opacity=".12" stroke-width="1"/>
    </g>`;
  return door(84) + door(296);
}

function dash() {
  return `
    <rect x="86" y="100" width="228" height="34" rx="10" fill="#15171c"/>
    <rect x="86" y="100" width="228" height="5" rx="2.5" fill="#2b2e34" opacity=".55"/>
    <rect x="86" y="126" width="228" height="24" fill="url(#bxDash)"/>
    <rect x="86" y="126" width="228" height="24" fill="url(#bxQuilt)"/>
    <path d="M90 148 Q200 143 310 148" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="1.5"/>

    <rect x="116" y="126" width="3.2" height="24" fill="#191b20"/>
    <rect x="114" y="135" width="7.2" height="5" rx="1.5" fill="var(--silver)"/>
    <rect x="156" y="126" width="3.2" height="24" fill="#191b20"/>
    <rect x="154" y="135" width="7.2" height="5" rx="1.5" fill="var(--silver)"/>
    <rect x="242" y="126" width="3.2" height="24" fill="#191b20"/>
    <rect x="240" y="135" width="7.2" height="5" rx="1.5" fill="var(--silver)"/>
    <rect x="282" y="126" width="3.2" height="24" fill="#191b20"/>
    <rect x="280" y="135" width="7.2" height="5" rx="1.5" fill="var(--silver)"/>

    <rect x="92" y="110" width="38" height="20" rx="5" fill="#07090c" stroke="var(--silver)" stroke-opacity=".35"/>
    <text x="111" y="124" text-anchor="middle" font-size="9.5" font-weight="600" fill="#e9f1fb">23.5</text>

    <g id="screen">
      <rect x="134" y="102" width="132" height="34" rx="7" fill="#07090c" stroke="var(--silver)" stroke-opacity=".45" stroke-width="1"/>
      <rect x="138" y="106" width="124" height="26" rx="4" fill="url(#bxScreen)"/>
      <text class="screen-temp" x="200" y="125" text-anchor="middle" font-size="16" font-weight="700" fill="#f3f7fc">23.5°</text>
      <g opacity=".7">
        <circle cx="156" cy="130" r="2.2" fill="#93a5ba"/>
        <circle cx="169" cy="130" r="2.2" fill="#93a5ba"/>
        <circle cx="182" cy="130" r="2.2" fill="#93a5ba"/>
        <circle cx="214" cy="130" r="2.2" fill="#93a5ba"/>
        <circle cx="227" cy="130" r="2.2" fill="#93a5ba"/>
        <circle cx="240" cy="130" r="2.2" fill="#93a5ba"/>
      </g>
      <circle class="screen-dot" cx="256" cy="110" r="2.4" fill="var(--accent)"/>
    </g>

    <rect x="104" y="148" width="192" height="9" rx="4.5" fill="#0c0e12" stroke="var(--silver)" stroke-opacity=".35"/>
    <rect x="146" y="150" width="14" height="5" rx="2.5" fill="var(--silver)"/>
    <rect x="240" y="150" width="14" height="5" rx="2.5" fill="var(--silver)"/>`;
}

function consoleBox() {
  return `
    <path d="M176 158 L224 158 Q230 210 226 300 L174 300 Q170 210 176 158 Z" fill="#15171c" stroke="var(--line)" stroke-width=".9"/>
    <path d="M181 162 L219 162 Q224 210 221 296 L179 296 Q176 210 181 162 Z" fill="var(--console)" stroke="#000" stroke-opacity=".10"/>
    <rect x="186" y="206" width="28" height="46" rx="7" fill="#0b0d11" stroke="#fff" stroke-opacity=".10"/>
    <rect x="191" y="214" width="18" height="30" rx="4" fill="#1b1f26" stroke="#fff" stroke-opacity=".10"/>
    <rect x="180" y="266" width="40" height="22" rx="9" fill="var(--console2)" stroke="#000" stroke-opacity=".10"/>
    <rect x="188" y="270" width="24" height="3" rx="1.5" fill="#000" fill-opacity=".16"/>`;
}

function seats() {
  return `
    <g id="seat-driver">
      <rect x="104" y="172" width="56" height="66" rx="14" fill="var(--seat)" class="seat-soft" stroke="var(--line)" stroke-width=".8"/>
      <rect x="102" y="238" width="60" height="67" rx="15" fill="var(--seat)" class="seat-soft" stroke="var(--line)" stroke-width=".8"/>
      <rect x="106" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".16"/>
      <rect x="149" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".16"/>
      <rect x="101" y="186" width="10" height="46" rx="5" fill="var(--roof)" stroke="var(--line)" stroke-width=".8"/>
      <rect x="153" y="186" width="10" height="46" rx="5" fill="var(--roof)" stroke="var(--line)" stroke-width=".8"/>
      <path d="M106 244 Q104 272 104 302 M155 244 Q157 272 157 302" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1"/>
      <path d="M132 244 L132 302" stroke="#fff" stroke-opacity=".12" stroke-dasharray="3 5"/>
      <rect x="117" y="305" width="30" height="23" rx="8" fill="var(--seatHead)" class="seat-head" stroke="var(--roof)" stroke-opacity=".55" stroke-width=".8"/>
    </g>
    <g id="seat-passenger">
      <rect x="240" y="172" width="56" height="66" rx="14" fill="var(--seat)" class="seat-soft" stroke="var(--line)" stroke-width=".8"/>
      <rect x="238" y="238" width="60" height="67" rx="15" fill="var(--seat)" class="seat-soft" stroke="var(--line)" stroke-width=".8"/>
      <rect x="242" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".16"/>
      <rect x="285" y="242" width="9" height="58" rx="4.5" fill="#000" fill-opacity=".16"/>
      <rect x="237" y="186" width="10" height="46" rx="5" fill="var(--roof)" stroke="var(--line)" stroke-width=".8"/>
      <rect x="289" y="186" width="10" height="46" rx="5" fill="var(--roof)" stroke="var(--line)" stroke-width=".8"/>
      <path d="M242 244 Q240 272 240 302 M291 244 Q293 272 293 302" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1"/>
      <path d="M268 244 L268 302" stroke="#fff" stroke-opacity=".10" stroke-dasharray="3 5"/>
      <rect x="253" y="305" width="30" height="23" rx="8" fill="var(--seatHead)" class="seat-head" stroke="var(--roof)" stroke-opacity=".55" stroke-width=".8"/>
    </g>`;
}

function rearBench() {
  return `
    <rect x="92" y="362" width="216" height="58" rx="14" fill="var(--seat)" stroke="#fff" stroke-opacity=".20" stroke-width="1"/>
    <rect x="90" y="416" width="220" height="30" rx="10" fill="var(--seat)" stroke="#fff" stroke-opacity=".18" stroke-width="1"/>
    <rect x="108" y="444" width="40" height="21" rx="7" fill="var(--seatHead)" class="seat-head" stroke="var(--roof)" stroke-opacity=".55" stroke-width=".8"/>
    <rect x="252" y="444" width="40" height="21" rx="7" fill="var(--seatHead)" class="seat-head" stroke="var(--roof)" stroke-opacity=".55" stroke-width=".8"/>
    <path d="M200 366 L200 444" stroke="#fff" stroke-opacity=".10" stroke-width="1"/>
    <path d="M94 364 Q200 358 306 364" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.2"/>
    <path d="M96 418 Q200 412 304 418" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="1"/>`;
}

function rear() {
  return `
    <path d="M108 470 Q200 461 292 470 L286 496 Q200 503 114 496 Z" fill="url(#bxGlass)" stroke="#20242a" stroke-width="1.8"/>
    <path d="M116 476 Q200 469 284 476" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>
    <path d="M98 494 Q200 488 302 494 L302 508 Q200 515 98 508 Z" fill="#121418" stroke="var(--line)" stroke-width=".9"/>
    <path d="M102 496 Q116 492 130 497 Q134 502 126 506 Q112 505 102 502 Z" fill="url(#bxRed)" opacity=".95"/>
    <path d="M298 496 Q284 492 270 497 Q266 502 274 506 Q288 505 298 502 Z" fill="url(#bxRed)" opacity=".95"/>
    <path d="M105 499 Q116 496 126 500" fill="none" stroke="#ffd6cb" stroke-opacity=".7" stroke-width="1"/>
    <path d="M295 499 Q284 496 274 500" fill="none" stroke="#ffd6cb" stroke-opacity=".7" stroke-width="1"/>
    <text x="200" y="505" text-anchor="middle" font-size="7.5" font-weight="700" letter-spacing="1.6" fill="#e9eef2" opacity=".9">BOX</text>
    <path d="M100 508 Q200 503 300 508" fill="none" stroke="#0b0d10" stroke-opacity=".35" stroke-width="2"/>`;
}

function ambient() {
  return `
    <path id="ambient-glow" d="M92 152 Q200 146 308 152" fill="none" stroke="var(--air)" stroke-width="9" stroke-opacity=".16" filter="url(#bxBlur)"/>
    <path id="ambient" d="M92 152 Q200 146 308 152" fill="none" stroke="var(--air)" stroke-width="2" stroke-opacity=".8"/>
    <path d="M88 160 L88 440 M312 160 L312 440" fill="none" stroke="var(--air)" stroke-width="3" stroke-opacity=".20" filter="url(#bxBlur)"/>
    <path d="M88 160 L88 440 M312 160 L312 440" fill="none" stroke="var(--air)" stroke-width="1.1" stroke-opacity=".55"/>`;
}

function airLayer() {
  const p = (d, cls) =>
    `<path class="air-path ${cls}" d="${d}" fill="none" stroke="var(--air)" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 10"/>`;
  return `
    <g id="air-layer">
      ${p("M200 156 Q156 236 132 298", "air-face")}
      ${p("M200 156 Q244 236 268 298", "air-face")}
      ${p("M196 156 Q164 168 132 176", "air-feet")}
      ${p("M204 156 Q236 168 268 176", "air-feet")}
      ${p("M190 154 Q160 112 126 88", "air-glass")}
      ${p("M200 154 L200 72", "air-glass")}
      ${p("M210 154 Q240 112 274 88", "air-glass")}
    </g>`;
}

function wheelAndConsole() {
  return `
    <g>
      <circle cx="112" cy="170" r="27" fill="none" stroke="var(--wheel)" stroke-width="7"/>
      <circle cx="112" cy="170" r="26" fill="none" stroke="#000" stroke-opacity=".10" stroke-width="1"/>
      <line x1="85" y1="170" x2="139" y2="170" stroke="var(--wheel)" stroke-width="6.5"/>
      <line x1="85" y1="170" x2="139" y2="170" stroke="#000" stroke-opacity=".08" stroke-width="1"/>
      <line x1="112" y1="176" x2="112" y2="196" stroke="var(--wheel)" stroke-width="5.5"/>
      <rect x="94" y="163" width="9" height="14" rx="4" fill="#15171c"/>
      <rect x="121" y="163" width="9" height="14" rx="4" fill="#15171c"/>
      <circle cx="98.5" cy="170" r="1.2" fill="var(--silver)" opacity=".7"/>
      <circle cx="125.5" cy="170" r="1.2" fill="var(--silver)" opacity=".7"/>
      <circle cx="112" cy="170" r="9" fill="var(--wheel)" stroke="var(--line)" stroke-width=".8"/>
      <circle cx="112" cy="170" r="3" fill="var(--wheelHub)"/>
    </g>`;
}

export function boxCabin(pal) {
  return `
  <svg class="cabin-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"
       style="${vars(pal)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${defs()}
    <g transform="translate(200 0) scale(.87 1) translate(-200 0)">
    ${body()}
    ${front()}
    ${mirrors()}
    ${cutaway()}
    ${windshield()}
    ${doors()}
    ${dash()}
    ${consoleBox()}
    ${seats()}
    ${wheelAndConsole()}
    ${rearBench()}
    ${rear()}
    ${ambient()}
    ${airLayer()}
    </g>
    <g class="bx-roof" clip-path="url(#bxClip)">
      <rect x="80" y="100" width="240" height="374" rx="20" fill="#bfe0ee" opacity=".07"/>
      <rect x="80" y="100" width="240" height="374" rx="20" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1"/>
    </g>
    <g aria-hidden="true">
      <rect x="74" y="112" width="5" height="350" rx="2.5" fill="var(--roof)" opacity=".9"/>
      <rect x="321" y="112" width="5" height="350" rx="2.5" fill="var(--roof)" opacity=".9"/>
      <path d="M79 140 L79 430 M321 140 L321 430" stroke="#000" stroke-opacity=".10" stroke-width="1"/>
    </g>
    <g transform="translate(200 0) scale(.87 1) translate(-200 0)">
      <g clip-path="url(#bxClip)">
        <rect x="0" y="0" width="${W}" height="${H}" filter="url(#bxGrain)" opacity=".16"/>
        <path d="M70 60 C120 30 280 30 330 60" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/>
      </g>
    </g>
  </svg>`;
}
