Realism Roleplay: your own Times Square billboard ads (v8.6)
=============================================================

Where: realism/worlds/new-york/ads/   (in your GitHub repo, or in the game folder on the Chromebook)

1. Copy your ad files into this ads folder.
   - Videos: .mp4 (H.264) or .webm. They play muted and on loop.
   - Images: .png, .jpg, .webp or .gif (first frame only).
   - Wide 2:1 pictures look best (for example 1920x960 or 1280x640).
   - Keep each file under about 50 MB (GitHub refuses files over 100 MB), and
     keep videos short (10-30 s, 720p) so the Chromebook keeps its FPS.

2. Open ads.json and list them:

   {
     "enabled": true,
     "keepBuiltIn": true,
     "fit": "cover",
     "ads": [
       "my-phone-ad.mp4",
       "my-laptop-ad.png",
       { "file": "my-search-ad.webm", "fit": "contain" },
       { "url": "https://example.com/some-ad.jpg" }
     ]
   }

   - Each ad gets its own screen design; the Times Square screens are spread across the designs,
     and One Times Square's tower screens use them too.
   - keepBuiltIn true: if you list fewer than 6 ads, the rest of the screens keep the built-in ads.
     keepBuiltIn false: ONLY your ads are shown (every screen), and with no ads the screens are black.
   - fit: "cover" fills the screen (edges may be cropped), "contain" shows the whole picture with
     black bars, "stretch" squashes it to the screen.
   - "enabled": false on one ad skips it; "enabled": false at the top turns all your ads off.
   - A "url" must allow other sites to use it (CORS); files in this folder always work.

3. Save, push to GitHub (web) or keep the file (Chromebook), reload the game (Ctrl+Shift+R).

4. In game, type /nyc ads to see how many loaded, how many videos are playing, and any problems.

Updates (deploy-web.sh / install-realism-roleplay.sh) never overwrite your ads.json or your ad files.
