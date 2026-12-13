
import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {publicMediaAddress,openMediaStream} from "./media-stream";
it.each(["127.0.0.1","10.0.0.1","169.254.169.254","192.168.1.1","172.16.0.1","100.64.0.1","0.0.0.0","::1","fe80::1","fc00::1","::ffff:127.0.0.1","2001:db8::1"])("rejects private or reserved network addresses %s",ip=>expect(publicMediaAddress(ip)).toBe(false));
it.each(["8.8.8.8","1.1.1.1","2606:4700:4700::1111"])("permits public storage IPs %s",ip=>expect(publicMediaAddress(ip)).toBe(true));
it.each(["http://example.test/file","https://localhost/file","https://127.0.0.1/file","https://user:password@example.test/file","https://example.test:123/file"])("rejects unsafe media URL before fetching %s",async url=>await expect(openMediaStream(url,AbortSignal.timeout(1000))).rejects.toThrow());
