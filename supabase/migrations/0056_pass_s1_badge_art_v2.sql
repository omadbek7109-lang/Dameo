-- The Season 01 Premium badge art was fixed (Dec 2) but phones kept the old picture from cache (same file name).
-- New file name -> every phone downloads the fixed picture. The old name stays on the site (same, fixed content).
update public.pass_rewards set art = 'pass/prem-17-v2.webp' where art = 'pass/prem-17.webp';
