# LUXE TOOLS

A Windows desktop app for customizing the Rich Presence activity on your Discord profile, with an editor on the left and a live preview on the right. It talks to the **Discord desktop app** through Discord's documented local IPC connection. It never asks for your Discord password or token.

## 1. Create a Discord application
1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and sign in.
2. Click **New Application**, name it (this name appears as the activity title, e.g. "Playing *Name*"), and accept the terms.

## 2. Find the Application ID
On the app's **General Information** page, copy the **Application ID** (17–20 digits). Paste it into LUXE TOOLS.

## 3. Upload artwork
1. In your app, open **Rich Presence → Art Assets** and upload an image (PNG, JPEG or WebP; 1024×1024 recommended).
2. Give it a name. Discord lowercases asset keys, so `Main-Art` becomes `main-art`.
3. Type that key into **Artwork asset key**. New assets can take a few minutes to appear.

## 4. Run LUXE TOOLS
Requires Node.js 20+ and the Discord **desktop** app running and signed in.

```
npm install
npm run dev      # development with hot reload
npm start        # build and run the production bundle
```

Fill in the fields, then click **Start**. "Activity sent" appears only after Discord acknowledges the request. Use **Update** to change a live activity (the elapsed timer keeps its original start) and **Stop** to clear it.

## 5. Check it from another Discord account
Use a second account that shares a server with you or is your friend, and open your profile or the member list. Your activity should show under "Playing". If it doesn't: in your own Discord, enable **Settings → Activity Privacy → Share your detected activity**, and make sure the other account can see your status. Presence can take several seconds to appear.

## Build the Windows installer
```
npm run dist
```
The installer is written to `release/LUXE-TOOLS-Setup-<version>.exe`. Build it on Windows for the most reliable result.

## Checks
```
npm run check    # typecheck, tests, production build
```
