const allowedOrigins = new Set([
  "http://localhost:5173",
  "https://devmeet-ten.vercel.app",
  "https://devmeet-882mubyz8-yash-mankar.vercel.app",
  "https://devmeet-yash-mankar.vercel.app",
  "https://devmeetup.me",
  "https://www.devmeetup.me",
]);

const isVercelPreviewOrigin = /^https:\/\/devmeet-[a-z0-9]+-yash-mankar\.vercel\.app$/;

const corsOrigin = (origin, callback) => {
  if (!origin || allowedOrigins.has(origin) || isVercelPreviewOrigin.test(origin)) {
    callback(null, true);
    return;
  }

  callback(new Error("Not allowed by CORS"));
};

module.exports = corsOrigin;
