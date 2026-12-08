import type { VideoItem } from '../types/video.ts';

function ytTvShow(
  id: string,
  videoId: string,
  title: string,
  duration: string,
  year: string,
  description: string,
  gradient = 'from-rose-950/60 via-zinc-900 to-zinc-950'
): VideoItem {
  const isLive = duration === 'LIVE';
  return {
    id,
    title,
    year,
    category: 'TV Shows',
    duration,
    channel: 'OpenFrame TV',
    servers: [
      {
        id: `srv-${id}`,
        label: isLive ? 'Live Feed 1 · HD' : 'Server 1 · HD Stream',
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1`,
        sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
        sourceHost: 'stream-hd',
        kind: 'iframe',
        quality: isLive ? 'LIVE' : 'HD',
      },
    ],
    downloads: [],
    posterUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    fallbackGradient: gradient,
    description,
    addedAt: '2026-12-08',
    published: true,
  };
}

export const TV_SHOWS_CATALOG: VideoItem[] = [
  // Kapil Comedy 24x7 Live Streams (oEmbed Verified)
  ytTvShow(
    'tv-kapil-live-1',
    'areVUxqmhmw',
    'Kapil Sharma Comedy Live · Rajesh Arora & Comedy Circus Nonstop',
    'LIVE',
    '24x7',
    '24x7 live comedy broadcast featuring Kapil Sharma, Rajesh Arora, and classic comedy sketches in clean ad-free playback.',
    'from-amber-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-live-2',
    '288ZG2gn_C4',
    'Kiku Sharda & Baccha Yadav Comedy Live Broadcast',
    'LIVE',
    '24x7',
    'Nonstop live stand-up & family comedy stream with Baccha Yadav and Bumper inside OpenFrame TV.',
    'from-amber-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-live-3',
    '6oi0uVLCmuo',
    'Krushna Abhishek & Sapna Beauty Parlour Live Comedy',
    'LIVE',
    '24x7',
    '24x7 live Hindi comedy marathon featuring Sapna, Nakli Bachchan, and Jaggu Dada.',
    'from-amber-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-live-4',
    'T3tUIiuIU8g',
    'Dr. Mashoor Gulati & Kapil Comedy Dose Live Stream',
    'LIVE',
    '24x7',
    'Live non-stop Dr. Mashoor Gulati and Kapil comedy special broadcast.',
    'from-amber-950/70 via-zinc-900 to-zinc-950'
  ),

  // Bigg Boss Full Episodes (oEmbed Verified)
  ytTvShow(
    'tv-bb-ep93',
    'fWIpv1XXGM0',
    'Bigg Boss · Full Episode 93 · Finale Spot Marketing Task',
    '1:07:42',
    '2026',
    'Contestants battle intensely for finale spots in a dramatic high-stakes task inside the Bigg Boss house.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-bb-ep92',
    'TUSToSvPXg4',
    'Bigg Boss · Weekend Ka Vaar Full Episode 92',
    '1:05:45',
    '2026',
    'Weekend Ka Vaar special full episode with dramatic nominations, eliminations, and host confrontation.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-bb-ep91',
    'FpjhjQyRl_w',
    'Bigg Boss · Full Episode 91 · House Drama & Captaincy',
    '1:06:22',
    '2026',
    'Full unedited Bigg Boss episode covering captaincy alliances, heated kitchen fights, and secret tasks.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-bb-ep89',
    'Jq6jD7Jg-y8',
    'Bigg Boss · Full Episode 89 · Family Week Special Moments',
    '1:12:59',
    '2026',
    'Emotional family week reunion episode with surprise house entries and heartfelt moments.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-bb-ep28',
    'lGIco3nQhiE',
    'Bigg Boss · Salman Khan Weekend Episode 28',
    '1:10:19',
    '2026',
    'Salman Khan grills housemates over game strategy and delivers the weekly reality check.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-bb-ep21',
    'cLZVhM3Fk2I',
    'Bigg Boss · Full Episode 21 · Weekend Confrontation',
    '1:07:46',
    '2026',
    'Full Weekend Ka Vaar episode featuring elimination suspense and celebrity guests.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-bb-rewind',
    'nCb2P8T1DuU',
    'Bigg Boss · Episode 5 · 20 Years Iconic Rewind Special',
    '1:10:17',
    '2026',
    'Full throwback reality episode celebrating iconic Bigg Boss twists and tasks.',
    'from-rose-950/70 via-zinc-900 to-zinc-950'
  ),

  // The Kapil Sharma Show Full Episodes (oEmbed Verified)
  ytTvShow(
    'tv-kapil-salman',
    'PnVFwkRdyLU',
    'The Kapil Sharma Show · Salman Khan Special Full Episode',
    '1:03:27',
    '2026',
    'Blockbuster celebrity comedy episode with Salman Khan, Chitrangda Singh, and hilarious family skits.',
    'from-indigo-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-gulati-1',
    '0MBzQgRUI78',
    'The Kapil Sharma Show · Kapil & Sunil Grover Maha Comedy Full Show',
    '1:54:09',
    'HD',
    'Nearly 2 hours of non-stop classic comedy featuring Kapil Sharma and Sunil Grover.',
    'from-indigo-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-rrr',
    'R-AaPXZyKKY',
    'The Kapil Sharma Show · RRR Mega Star Special Ep 218 Full',
    '53:21',
    'HD',
    'Full star-studded comedy episode with RRR cast, music, dance, and Sapna comedy.',
    'from-indigo-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-ep325',
    '8ex8IG5lMiY',
    'The Kapil Sharma Show S2 · TV Queens Ep 325 Full Episode',
    '1:10:20',
    'HD',
    'Full Season 2 comedy episode with Ankita Lokhande, Divyanka Tripathi, Urvashi & Anita.',
    'from-indigo-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-sapna',
    'J_nqcsZTpPc',
    'The Kapil Sharma Show · Sapna Musical Parlour Full Comedy',
    '52:26',
    'HD',
    'Extended Kapil Sharma comedy episode filled with musical parodies and laugh-out-loud punches.',
    'from-indigo-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kapil-gulati-4k',
    'M69hf4qcgJ0',
    'Dr. Mashoor Gulati Comedy Blast · Full Special',
    '58:48',
    '2026',
    'Best Dr. Gulati clinic comedy special episode in crisp HD inside OpenFrame.',
    'from-indigo-950/70 via-zinc-900 to-zinc-950'
  ),

  // CID & Crime Patrol Full Episodes (oEmbed Verified)
  ytTvShow(
    'tv-cid-s2-ep67',
    'lwhRi8lfBJg',
    'CID Season 2 · Ep 67 · Mystery Accident Investigation Full Episode',
    '46:13',
    '2026',
    'ACP Pradyuman, Daya, and Abhijeet untangle a mysterious accident case in CID Season 2.',
    'from-sky-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-cid-ep969',
    'psMg8wYP754',
    'CID · Ep 969 · A Shocking Case Full Episode',
    '42:59',
    'HD',
    'Classic thrilling CID investigation episode packed with forensic clues by Dr. Salunkhe.',
    'from-sky-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-cid-amnesia',
    'Fbp0SR56Ryk',
    'CID · Jungle Amnesia Mystery Full Episode',
    '43:56',
    'HD',
    'CID team rescues an amnesia patient in the monsoon forest and uncovers a deep conspiracy.',
    'from-sky-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-cid-salunkhe',
    'DONm8KYOEtY',
    'CID · Forensic Mystery Case Full Episode',
    '41:50',
    'HD',
    'Dr. Salunkhe uncovers hidden forensic evidence to crack a high-profile CID case.',
    'from-sky-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-cid-spy',
    'cVZkADnsSI0',
    'CID · Team CID Spy Mission Full Episode',
    '42:22',
    '2025',
    'Full undercover CID investigation episode chasing a mastermind criminal.',
    'from-sky-950/70 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-crimepatrol-ep10',
    'T4uRP5ZAwEU',
    'Crime Patrol · Ep 10 · Ek Anjaani Talash Full Episode',
    '49:20',
    '2026',
    'Suspenseful real-life inspired police investigation drama full episode.',
    'from-zinc-900 via-rose-950/50 to-zinc-950'
  ),
  ytTvShow(
    'tv-crimepatrol-satark',
    'sAJKeFkPTfc',
    'Crime Patrol Satark · Petrol Can Mystery Full Episode',
    '42:42',
    'HD',
    'Inspector series mystery episode reconstructing clues step-by-step.',
    'from-zinc-900 via-rose-950/50 to-zinc-950'
  ),

  // Taarak Mehta, Khatron Ke Khiladi & Hindi TV Serials (oEmbed Verified)
  ytTvShow(
    'tv-tmkoc-4888',
    'RkHTS3tLYSo',
    'Taarak Mehta Ka Ooltah Chashmah · Ep 4888 · Popatlal Full Episode',
    '20:25',
    '2026',
    'Gokuldham society full family comedy episode featuring Jethalal, Bhide, and Popatlal.',
    'from-emerald-950/60 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-tmkoc-bhide',
    'g6xmzXtI2CE',
    'Taarak Mehta Ka Ooltah Chashmah · Bhide Cylinder Comedy Full',
    '54:05',
    'HD',
    'Extended comedy movie-length episode from Gokuldham society.',
    'from-emerald-950/60 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kkk-s15-10',
    'daiI5yprkE4',
    'Khatron Ke Khiladi S15 · Full Episode 10 · Lights Camera Khatra',
    '1:04:37',
    '2026',
    'Extreme stunt reality show full episode with high-adrenaline water and height challenges.',
    'from-orange-950/60 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-kkk-s15-18',
    'YMts4ZwJjVU',
    'Khatron Ke Khiladi S15 · Full Episode 18 · Epic Showdown',
    '1:12:39',
    '2026',
    'Full reality stunt showdown episode with daring stunts and elimination twist.',
    'from-orange-950/60 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-serial-milke',
    'XkyJoG0YPx0',
    'Milke Bhi Hum Na Mile · Hindi Family TV Serial Full Ep 01',
    '24:39',
    '2026',
    'Emotional Hindi family television drama full premiere episode.',
    'from-purple-950/60 via-zinc-900 to-zinc-950'
  ),
  ytTvShow(
    'tv-serial-baazigar',
    '7mjzt7ibzJw',
    'The Secret Baazigar · Hindi Drama Serial Full Show',
    '2:00:38',
    '2025',
    'Feature-length Hindi television drama special inside OpenFrame.',
    'from-purple-950/60 via-zinc-900 to-zinc-950'
  ),
];
