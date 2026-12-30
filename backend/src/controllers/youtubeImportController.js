const service = require('../services/youtubeThaiService');

const handle = (action) => async (req, res) => {
  try {
    return res.json({ success: true, ...(await action(req)) });
  } catch (err) {
    console.error('YouTube import error:', err.message);
    return res.status(400).json({ success: false, message: err.message });
  }
};

module.exports = {
  status: handle(async () => ({ status: await service.getStatus() })),
  collect: handle(async () => {
    service.startCollect();
    return {};
  }),
  songs: handle(async (req) => {
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const { songs } = await service.selectSongs();
    return { songs: songs.slice(offset, offset + 100), total: songs.length };
  }),
  excludeSong: handle(async (req) => {
    await service.setVideoExcluded(req.params.id);
    return {};
  }),
  setChannel: handle(async (req) => {
    await service.setChannelExcluded(req.params.id, Boolean(req.body.excluded));
    return {};
  }),
  importAll: handle(async (req) => {
    const added = await service.importSelected(req.user.id);
    return { added, message: `เพิ่มเพลงไทยแล้ว ${added.toLocaleString()} เพลง` };
  }),
};
