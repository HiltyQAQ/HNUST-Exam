-- 每个匿名设备只有一个摘要，不记录原始凭据、IP、作答文字或作答时间。
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  c_total INTEGER NOT NULL DEFAULT 0,
  c_correct INTEGER NOT NULL DEFAULT 0,
  py_total INTEGER NOT NULL DEFAULT 0,
  py_correct INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS answers (
  device INTEGER NOT NULL REFERENCES devices(id),
  qid TEXT NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0,1)),
  PRIMARY KEY (device,qid)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS question_totals (
  qid TEXT PRIMARY KEY,
  total INTEGER NOT NULL CHECK (total >= 0),
  correct INTEGER NOT NULL CHECK (correct BETWEEN 0 AND total)
) WITHOUT ROWID;

-- 只在答案变化时更新统计，避免查看单题或排名时扫描所有同学的作答记录。
CREATE TRIGGER IF NOT EXISTS answer_added AFTER INSERT ON answers BEGIN
  INSERT INTO question_totals(qid,total,correct) VALUES(NEW.qid,1,NEW.ok)
    ON CONFLICT(qid) DO UPDATE SET total=total+1,correct=correct+NEW.ok;
  UPDATE devices SET
    c_total=c_total+(NEW.qid GLOB 'C-*'), c_correct=c_correct+NEW.ok*(NEW.qid GLOB 'C-*'),
    py_total=py_total+(NEW.qid GLOB 'PY-*'), py_correct=py_correct+NEW.ok*(NEW.qid GLOB 'PY-*')
    WHERE id=NEW.device;
END;
CREATE TRIGGER IF NOT EXISTS answer_changed AFTER UPDATE OF ok ON answers WHEN OLD.ok<>NEW.ok BEGIN
  UPDATE question_totals SET correct=correct+NEW.ok-OLD.ok WHERE qid=NEW.qid;
  UPDATE devices SET
    c_correct=c_correct+(NEW.ok-OLD.ok)*(NEW.qid GLOB 'C-*'),
    py_correct=py_correct+(NEW.ok-OLD.ok)*(NEW.qid GLOB 'PY-*')
    WHERE id=NEW.device;
END;
CREATE TRIGGER IF NOT EXISTS visibility_changed AFTER UPDATE OF enabled ON devices WHEN NEW.enabled<>OLD.enabled BEGIN
  UPDATE question_totals SET
    total=total+(NEW.enabled-OLD.enabled),
    correct=correct+(NEW.enabled-OLD.enabled)*
      (SELECT ok FROM answers WHERE device=NEW.id AND qid=question_totals.qid)
    WHERE qid IN (SELECT qid FROM answers WHERE device=NEW.id);
END;

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device INTEGER NOT NULL REFERENCES devices(id),
  local_key TEXT NOT NULL,
  qid TEXT NOT NULL,
  text TEXT NOT NULL,
  photo_count INTEGER NOT NULL CHECK (photo_count BETWEEN 0 AND 6),
  photo_chars INTEGER NOT NULL CHECK (photo_chars BETWEEN 0 AND 600000),
  revision TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0 CHECK (likes>=0),
  UNIQUE(device,local_key)
);
CREATE INDEX IF NOT EXISTS notes_by_question ON notes(qid,likes DESC,id DESC);
-- 图片单独存储，翻页和点赞都不读写图片正文。
CREATE TABLE IF NOT EXISTS images (
  note INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  photos TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS likes (
  note INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  device INTEGER NOT NULL REFERENCES devices(id),
  PRIMARY KEY (note,device)
) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS like_added AFTER INSERT ON likes BEGIN
  UPDATE notes SET likes=likes+1 WHERE id=NEW.note;
END;
CREATE TRIGGER IF NOT EXISTS like_removed AFTER DELETE ON likes BEGIN
  UPDATE notes SET likes=likes-1 WHERE id=OLD.note;
END;
