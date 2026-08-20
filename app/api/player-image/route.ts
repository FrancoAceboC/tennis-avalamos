import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type WikiPage = {
  title?: string;
  thumbnail?: { source?: string };
  imageinfo?: Array<{ thumburl?: string; url?: string }>;
};

type WikiResponse = {
  query?: {
    pages?: Record<string, WikiPage>;
    categorymembers?: Array<{ title?: string }>;
  };
};

type WikidataSearchResponse = {
  search?: Array<{ id?: string; label?: string; description?: string }>;
};

type WikidataEntityResponse = {
  entities?: Record<string, {
    claims?: {
      P18?: Array<{ mainsnak?: { datavalue?: { value?: string } } }>;
    };
  }>;
};

const CACHE_CONTROL = 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800';
const USER_AGENT = 'AvalamosTennis/1.1 (private friends tennis app)';
const WIKI_LANGS = ['en', 'es', 'it', 'fr', 'de', 'cs', 'pl', 'nl', 'pt', 'sr'];

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokensOf(name: string) {
  return normalize(name).split(' ').filter((token) => token.length > 1);
}

function nameScore(title: string, expectedName: string) {
  const titleNorm = normalize(title);
  const tokens = tokensOf(expectedName);
  if (!tokens.length) return 0;
  let score = 0;
  for (const token of tokens) if (titleNorm.includes(token)) score += 2;
  if (titleNorm.includes(normalize(expectedName))) score += 10;
  if (/tennis|open|masters|wimbledon|roland|us open|australian/i.test(title)) score += 1;
  if (/logo|flag|signature|autograph|court|stadium|draw|trophy/i.test(title)) score -= 8;
  return score;
}

async function jsonFetch<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      next: { revalidate: 60 * 60 * 24 * 30 },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function bestThumbnail(data: WikiResponse | null, expectedName: string) {
  const pages = Object.values(data?.query?.pages ?? {})
    .filter((page) => Boolean(page.thumbnail?.source))
    .sort((a, b) => nameScore(b.title ?? '', expectedName) - nameScore(a.title ?? '', expectedName));
  return pages[0]?.thumbnail?.source ?? null;
}

function bestCommonsImage(data: WikiResponse | null, expectedName: string) {
  const pages = Object.values(data?.query?.pages ?? {})
    .filter((page) => Boolean(page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url))
    .sort((a, b) => nameScore(b.title ?? '', expectedName) - nameScore(a.title ?? '', expectedName));
  return pages[0]?.imageinfo?.[0]?.thumburl ?? pages[0]?.imageinfo?.[0]?.url ?? null;
}

async function commonsFile(fileName: string, expectedName: string) {
  const title = fileName.startsWith('File:') ? fileName : `File:${fileName}`;
  const data = await jsonFetch<WikiResponse>(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=1200&titles=${encodeURIComponent(title)}`,
  );
  return bestCommonsImage(data, expectedName);
}

async function photoFromWikidata(name: string) {
  for (const language of ['en', 'es']) {
    const search = await jsonFetch<WikidataSearchResponse>(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=${language}&uselang=${language}&type=item&limit=10&search=${encodeURIComponent(name)}`,
    );
    const candidates = (search?.search ?? [])
      .filter((candidate) => {
        const label = normalize(candidate.label ?? '');
        const expected = normalize(name);
        const desc = normalize(candidate.description ?? '');
        return label === expected || (tokensOf(name).every((token) => label.includes(token)) && desc.includes('tennis'));
      })
      .map((candidate) => candidate.id)
      .filter(Boolean)
      .slice(0, 5) as string[];

    if (!candidates.length) continue;
    const entities = await jsonFetch<WikidataEntityResponse>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${encodeURIComponent(candidates.join('|'))}`,
    );
    for (const id of candidates) {
      const fileName = entities?.entities?.[id]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (typeof fileName === 'string' && fileName) {
        const image = await commonsFile(fileName, name);
        if (image) return image;
      }
    }
  }
  return null;
}

async function photoFromExactWikipedia(name: string) {
  const encodedTitle = encodeURIComponent(name.replace(/ /g, '_'));
  for (const lang of WIKI_LANGS) {
    const exact = await jsonFetch<WikiResponse>(
      `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=1200&titles=${encodedTitle}`,
    );
    const photo = bestThumbnail(exact, name);
    if (photo) return photo;
  }
  return null;
}

async function photoFromWikipediaSearch(name: string, tour: string, country: string) {
  const queries = [
    `\"${name}\" tennis player`,
    `${name} tennis`,
    `${name} ${tour} tennis`,
    country ? `${name} ${country} tennis` : '',
  ].filter(Boolean);

  for (const lang of WIKI_LANGS) {
    for (const queryText of queries.slice(0, lang === 'en' || lang === 'es' ? 4 : 2)) {
      const data = await jsonFetch<WikiResponse>(
        `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=0&gsrlimit=8&gsrsearch=${encodeURIComponent(queryText)}&prop=pageimages&piprop=thumbnail&pithumbsize=1200`,
      );
      const photo = bestThumbnail(data, name);
      if (photo) return photo;
    }
  }
  return null;
}

async function photoFromCommonsCategory(name: string) {
  const category = await jsonFetch<WikiResponse>(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmnamespace=6&cmtype=file&cmlimit=40&cmtitle=${encodeURIComponent(`Category:${name}`)}`,
  );
  const titles = (category?.query?.categorymembers ?? []).map((item) => item.title).filter(Boolean).slice(0, 25) as string[];
  if (!titles.length) return null;
  const data = await jsonFetch<WikiResponse>(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=1200&titles=${encodeURIComponent(titles.join('|'))}`,
  );
  return bestCommonsImage(data, name);
}

async function photoFromCommonsSearch(name: string, tour: string, country: string) {
  const queries = [
    `intitle:\"${name}\"`,
    `\"${name}\"`,
    `\"${name}\" tennis`,
    `${name} ${tour}`,
    country ? `${name} ${country}` : '',
  ].filter(Boolean);

  for (const queryText of queries) {
    const data = await jsonFetch<WikiResponse>(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=25&gsrsearch=${encodeURIComponent(queryText)}&prop=imageinfo&iiprop=url&iiurlwidth=1200`,
    );
    const photo = bestCommonsImage(data, name);
    if (photo) return photo;
  }
  return null;
}

async function findPhoto(name: string, tour: string, country: string) {
  // P18 de Wikidata es la fuente más confiable para asociar la foto a la persona correcta.
  const wikidata = await photoFromWikidata(name);
  if (wikidata) return wikidata;

  const exact = await photoFromExactWikipedia(name);
  if (exact) return exact;

  const searched = await photoFromWikipediaSearch(name, tour, country);
  if (searched) return searched;

  const category = await photoFromCommonsCategory(name);
  if (category) return category;

  return photoFromCommonsSearch(name, tour, country);
}

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get('name')?.trim();
  const tour = request.nextUrl.searchParams.get('tour')?.trim().toUpperCase() ?? '';
  const country = request.nextUrl.searchParams.get('country')?.trim().toUpperCase() ?? '';
  if (!name || name.length > 120) {
    return NextResponse.redirect(new URL('/assets/player-placeholder.svg', request.url), 307);
  }

  const image = await findPhoto(name, tour, country);
  if (!image) {
    const fallback = NextResponse.redirect(new URL('/assets/player-placeholder.svg', request.url), 307);
    fallback.headers.set('Cache-Control', 'public, max-age=1800, s-maxage=21600');
    return fallback;
  }

  try {
    const remote = await fetch(image, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
      next: { revalidate: 60 * 60 * 24 * 30 },
    });
    if (!remote.ok) throw new Error('IMAGE_FETCH_FAILED');
    const body = await remote.arrayBuffer();
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': remote.headers.get('content-type') ?? 'image/jpeg',
        'Cache-Control': CACHE_CONTROL,
      },
    });
  } catch {
    const fallback = NextResponse.redirect(new URL('/assets/player-placeholder.svg', request.url), 307);
    fallback.headers.set('Cache-Control', 'public, max-age=1800, s-maxage=21600');
    return fallback;
  }
}
