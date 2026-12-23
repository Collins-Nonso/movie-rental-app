import {genreList,trailerSource} from './media.js';
// Parse naira as decimal digits, without floating-point currency arithmetic.
export function nairaToKobo(input) {
  const value = String(input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Enter a non-negative price with at most two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const kobo = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(kobo)) throw new Error('Price is too large.');
  return kobo;
}
export function koboToInput(value) {
  return Number.isSafeInteger(value) && value >= 0 ? `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}` : '';
}
export function recordId(record) {
  const id = record?.id ?? record?._id;
  if (typeof id !== 'string' || !id) throw new Error('Record ID missing from API response.');
  return id;
}
export function listEnvelope(envelope, page = 1, limit = 10) {
  const data = envelope?.data;
  const items = Array.isArray(data) ? data : data?.items;
  if (envelope?.success !== true || !Array.isArray(items)) throw new Error('Unexpected list response from API.');
  const p = data?.pagination ?? envelope.pagination ?? (Array.isArray(data) ? {} : data) ?? {};
  const total = [p.total, p.totalItems, p.totalRecords].find(Number.isSafeInteger);
  const totalPages = [p.totalPages, p.pages].find(v => Number.isSafeInteger(v) && v >= 0) ??
    (Number.isSafeInteger(total) ? Math.ceil(total / limit) : undefined);
  const hasNext = typeof p.hasNextPage === 'boolean' ? p.hasNextPage :
    typeof p.hasNext === 'boolean' ? p.hasNext :
    totalPages !== undefined ? page < totalPages : items.length >= limit;
  return {items, page, total, totalPages, hasNext};
}
export const emptyMovie = {
  title:'', description:'', genres:'', releaseYear:String(new Date().getFullYear()),
  durationMinutes:'90', language:'English', posterUrl:'', trailerUrl:'', price:'0.00',
  rentalDurationHours:'48', isAvailable:true, isPublished:false,
};
export function movieForm(record) {
  return {title: record.title ?? '', description:record.description ?? '',
    genres:Array.isArray(record.genres) ? record.genres.join(', ') : '',
    releaseYear:String(record.releaseYear ?? ''), durationMinutes:String(record.durationMinutes ?? ''),
    language:record.language ?? 'English', posterUrl:record.posterUrl ?? '', trailerUrl:record.trailerUrl ?? '',
    price:koboToInput(record.rentalPriceKobo), rentalDurationHours:String(record.rentalDurationHours ?? ''),
    isAvailable:record.isAvailable === true, isPublished:record.isPublished === true};
}
function positiveInt(value, name, min=1) {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < min)
    throw new Error(`${name} must be a whole number of at least ${min}.`);
  return Number(value);
}
export function moviePayload(form, existing = null) {
  const title = form.title.trim(), description = form.description.trim(), language = form.language.trim();
  const genres = genreList(form.genres);
  if (!title || !description || !genres.length || !language) throw new Error('Title, description, genres and language are required.');
  const posterUrl = form.posterUrl.trim();
  if (posterUrl) {
    let url;
    try {url = new URL(posterUrl);} catch {throw new Error('Enter a valid poster URL.');}
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Poster URL must use HTTP or HTTPS.');
  }
  const trailerUrl=String(form.trailerUrl||'').trim();
  if(trailerUrl&&!trailerSource(trailerUrl))throw new Error('Enter a supported HTTPS YouTube, Vimeo, MP4 or WebM trailer link.');
  return {title, description, genres, language,
    releaseYear:positiveInt(form.releaseYear,'Release year',1888),
    durationMinutes:positiveInt(form.durationMinutes,'Duration'),
    rentalPriceKobo:nairaToKobo(form.price),
    rentalDurationHours:positiveInt(form.rentalDurationHours,'Rental duration'),
    isAvailable:form.isAvailable === true, isPublished:form.isPublished === true,
    ...(posterUrl ? {posterUrl} : existing?.posterUrl ? {posterUrl:null} : {}),
    ...(trailerUrl ? {trailerUrl} : existing?.trailerUrl ? {trailerUrl:null} : {})};
}
export function movieMatches(movie, search, filter) {
  const q = search.trim().toLowerCase();
  const matches = !q || [movie.title, movie.description, movie.language, ...(movie.genres ?? [])]
    .some(v=>typeof v==='string' && v.toLowerCase().includes(q));
  return matches && (!filter || (filter==='published' && movie.isPublished) ||
    (filter==='draft' && !movie.isPublished) || (filter==='unavailable' && !movie.isAvailable));
}
