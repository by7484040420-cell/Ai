/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-5ccb27be'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "367c4ada4fac249e2e1f7d6de7a393e2"
  }, {
    "url": "pwa-512x512.png",
    "revision": "158eaebb71322393543aa21363dfc5f9"
  }, {
    "url": "pwa-192x192.png",
    "revision": "969267dc43b570989adf9572771ad7ea"
  }, {
    "url": "index.html",
    "revision": "5d7e9d5e88123b76470647e747733097"
  }, {
    "url": "icon.svg",
    "revision": "d28514691d2e05646f50d6c9f0b5411d"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "c34a0e4b423cb98d576c5145e3ef417c"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-CK-nEGUw.css",
    "revision": null
  }, {
    "url": "assets/index-BlVpRoec.js",
    "revision": null
  }, {
    "url": "assets/hls-3iQDLIyC.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "c34a0e4b423cb98d576c5145e3ef417c"
  }, {
    "url": "icon.svg",
    "revision": "d28514691d2e05646f50d6c9f0b5411d"
  }, {
    "url": "pwa-192x192.png",
    "revision": "969267dc43b570989adf9572771ad7ea"
  }, {
    "url": "pwa-512x512.png",
    "revision": "158eaebb71322393543aa21363dfc5f9"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "367c4ada4fac249e2e1f7d6de7a393e2"
  }, {
    "url": "manifest.webmanifest",
    "revision": "c179c79b33b9f7b015506a354a0f714d"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/\/api\/(youtube|archive|free-movies|peertube|live-hub|ott-shelves|tv-shows).*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "openframe-catalog-api-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 80,
      maxAgeSeconds: 86400
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/i\.ytimg\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "openframe-yt-thumbs-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 250,
      maxAgeSeconds: 1209600
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/archive\.org\/services\/img\/.*/i, new workbox.CacheFirst({
    "cacheName": "openframe-ia-thumbs-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 250,
      maxAgeSeconds: 1209600
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "openframe-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 12,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
