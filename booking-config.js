"use strict";

// Public identifiers only. Place IDs are optional for the resource/service queries.
const bookingConfig = (() => {
  const callback = "https://anybirdie.github.io/anybirdie.com/booking/confirmation";
  return {
    baseUrl: "https://sb.influres.com/reserve/hyperscheduling/http/v1/public/pub_610f38d3-4d4f-46f6-a0aa-cbe0fa764a06",
    timeZone: "Asia/Singapore",
    checkout: { return_url: callback, cancel_url: callback },
    outlets: {
      katong: {
        placeId: null,
        bays: { 1: "a667a5a1-ce82-4826-8a72-c71801fbdc2d", 2: "bfd18786-e6c6-4469-8316-9584310cd71a" },
        services: [
          { id: "67a959ed-6015-47d6-9f2b-8cce7249e3b9", bay: 1, mode: "course" },
          { id: "ec9ba4bb-de18-45a9-bb74-297ffde5113b", bay: 2, mode: "course" },
          { id: "0737edd8-55a7-4631-baa6-035085b90261", bay: "suite", mode: "suite" }
        ]
      },
      kitchener: {
        placeId: null,
        bays: { 1: "2353c739-e949-403e-a738-fdbd88949386", 2: "a7444291-0200-43a5-b965-cb511bc1f2fa" },
        services: [
          { id: "3a201c10-f3aa-4030-971b-f1bf44b86c15", bay: 1, mode: "course" },
          { id: "d2f4c7f1-8ace-47ee-b178-3a363aea93ae", bay: 2, mode: "course" },
          { id: "13583054-54b5-4c75-b7c7-77d360b060ad", bay: 2, mode: "range" },
          { id: "192a063e-d0e2-4a15-ba71-cabfd8e47f65", bay: "suite", mode: "suite" }
        ]
      }
    }
  };
})();

if (typeof module !== "undefined") module.exports = bookingConfig;
