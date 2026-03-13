# Hiseeu Camera Client

A solution to a problem that doesn't exist

### Our DVR broke.

Well, technically only the power supply broke. The DVR worked fine, it just couldn't supply enough power to the hard drive to record anything from the cameras. So we ended up just getting a new one.

With the old DVR, we were able to view the camera feeds on the locally hosted server, with no installations needed. I expected the new DVR to have a similar system. I was mistaken.

> WebPlayer.exe
> Insecure download blocked.

Nope. China can stay away from my computer.

### Time for some reverse engineering!

I figured, it's probably just some livestream URL, right? The manual says you can open the feed in VLC, so it's gotta be easy to find. And it actually was. Right in the network settings section, the RTSP URLs were listed for each camera. So I lied, I didn't actually need to reverse engineer anything. Aw, man.

That said, I did use Inspect Elements to monitor the network activity and copy some of the functionality of the web UI (which works for everything except actually playing the streams) into this app.

### Features

- Fast interface
- Runs locally
- Easy setup
- Live RTSP camera feeds

Yeah... this doesn't currently support playback/recording. I'm working on it, though. This is just the first version. I threw this together as a proof-of-concept using Copilot, so there's a lot of slop code that needs cleaning up. But for now, this will do, and it's probably faster than the spyware that China wants me to install.

---



Feel free to use this code for whatever you want. I don't care. Just credit me or something, and maybe join my [Discord](https://discord.gg/t4wp5t9DsN) and let me know if you found it helpful.
