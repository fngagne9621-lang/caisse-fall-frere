// Simple service worker for offline caching (manual update on reload)
const CACHE = 'caisse-v3-1-cache-v1';
const FILES = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/app_v31.js',
  '/manifest.json'
];
self.addEventListener('install', (evt)=>{
  evt.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));
});
self.addEventListener('activate', (evt)=>{ evt.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (evt)=>{ evt.respondWith(caches.match(evt.request).then(resp=>resp||fetch(evt.request))); });