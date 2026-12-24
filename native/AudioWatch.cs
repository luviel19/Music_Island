// События Core Audio для устройства вывода по умолчанию. Звук и микрофон не открываем.
// Передаём смену выхода, полноэкранного режима и активности связи. При закрытии stdin завершаемся вместе с Electron.
using System;
using System.Security.Cryptography.X509Certificates;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevices {
    void EnumAudioEndpoints(int flow, int mask, out IntPtr list);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice endpoint);
    void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IDevice device);
    void RegisterEndpointNotificationCallback(INotifications listener);
    void UnregisterEndpointNotificationCallback(INotifications listener);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevice {
    void Activate(ref Guid iid, int ctx, IntPtr p, out IntPtr o);
    void OpenPropertyStore(int mode, out IProperties store);
    void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    void GetState(out uint state);
}
[StructLayout(LayoutKind.Sequential)]
public struct Key {
    public Guid fmt;
    public uint id;
    public Key(string guid, uint pid) { fmt = new Guid(guid); id = pid; }
}
[StructLayout(LayoutKind.Explicit, Size=24)]
struct Value {
    [FieldOffset(0)] public ushort type;
    [FieldOffset(8)] public uint number;
    [FieldOffset(8)] public IntPtr text;
}
[ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IProperties {
    void GetCount(out uint count);
    void GetAt(uint index, out Key key);
    void GetValue(ref Key key, out Value value);
}
[ComVisible(true), Guid("7991EEC9-7E89-4D85-8390-6C703CEC60C0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface INotifications {
    void OnDeviceStateChanged([MarshalAs(UnmanagedType.LPWStr)] string id, uint state);
    void OnDeviceAdded([MarshalAs(UnmanagedType.LPWStr)] string id);
    void OnDeviceRemoved([MarshalAs(UnmanagedType.LPWStr)] string id);
    void OnDefaultDeviceChanged(int flow, int role, [MarshalAs(UnmanagedType.LPWStr)] string id);
    void OnPropertyValueChanged([MarshalAs(UnmanagedType.LPWStr)] string id, Key key);
}

[ComVisible(true), ClassInterface(ClassInterfaceType.None)]
public sealed class AudioWatch : INotifications {
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref Value value);
    static readonly Key Form = new Key("1da5d803-d492-4edd-8c23-e0c0ffee7f0e", 0);
    static readonly Key Name = new Key("a45c254e-df1c-4efd-8020-67d146a850e0", 14);
    internal static bool IsHeadset(uint form, string name) {
        return form == 3 || form == 5 || Regex.IsMatch(name ?? "", "headphones?|headset|earbuds?|airpods|наушник|гарнитур", RegexOptions.IgnoreCase);
    }
    static string DefaultHeadset(IDevices devices) {
        IDevice dev = null;
        IProperties store = null;
        try {
            if (devices.GetDefaultAudioEndpoint(0, 1, out dev) < 0 || dev == null) return null;
            string id; dev.GetId(out id);
            dev.OpenPropertyStore(0, out store);
            Value v; Key k = Form;
            store.GetValue(ref k, out v);
            uint form = v.type == 19 || v.type == 3 ? v.number : 0;
            PropVariantClear(ref v);
            if (form == 3 || form == 5) return id;
            k = Name;
            store.GetValue(ref k, out v);
            try { return IsHeadset(form, v.type == 31 ? Marshal.PtrToStringUni(v.text) : null) ? id : null; }
            finally { PropVariantClear(ref v); }
        } catch (COMException) { return null; }
        finally {
            if (store != null) Marshal.ReleaseComObject(store);
            if (dev != null) Marshal.ReleaseComObject(dev);
        }
    }

    readonly ConcurrentQueue<string> lost = new ConcurrentQueue<string>();
    readonly AutoResetEvent changed = new AutoResetEvent(false);
    volatile bool done;
    int setVolume=-1;volatile bool resetVolume;
    string current, previous;
    long until;
    // Windows может сменить выход раньше, чем сообщит об отключении старого.
    internal void Update(string next, long now) {
        bool pause = false;
        string id;
        while (lost.TryDequeue(out id)) {
            if (id == null) continue;
            if (id == current || (id == previous && now <= until)) {
                pause = true;
                current = previous = null;
                if (id == next) next = null;
            }
        }
        if (current != next) {
            if (current != null) { previous = current; until = now + 1500; }
            current = next;
        }
        if (pause) Console.WriteLine("unplug");
    }
    public void OnDeviceStateChanged(string id, uint state) {
        if ((state & 1) == 0) lost.Enqueue(id);
        changed.Set();
    }
    public void OnDeviceRemoved(string id) { lost.Enqueue(id); changed.Set(); }
    public void OnDeviceAdded(string id) { changed.Set(); }
    public void OnDefaultDeviceChanged(int flow, int role, string id) { if (flow == 0 && role == 1) {resetVolume=true;changed.Set();} }
    public void OnPropertyValueChanged(string id, Key key) { if (key.fmt == Form.fmt || key.fmt == Name.fmt) changed.Set(); }

    void Run(string[] args) {
        var devices = (IDevices)new Enumerator();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        devices.RegisterEndpointNotificationCallback(this);
        try {
            current = DefaultHeadset(devices);
            Console.WriteLine("ready");
            var reader = new Thread(() => {
                try {
                    string input;
                    while((input=Console.ReadLine())!=null) {
                        if(input.Length==0)break;
                        int amount;
                        if(int.TryParse(input,out amount)&&amount>=0&&amount<=100){Interlocked.Exchange(ref setVolume,amount);changed.Set();}
                    }
                } finally { done = true; changed.Set(); }
            });
            reader.IsBackground = true;
            reader.Start();
            bool? game=null, chat=null;
            bool volume=Array.IndexOf(args,"output")>=0;
            long nextCheck=0;
            using(var observer=new VolumeObserver())
            while (!done) {
                bool eventReceived=changed.WaitOne(volume?280:args.Length==0?Timeout.Infinite:800);
                if(done)break;
                int amount=Interlocked.Exchange(ref setVolume,-1);
                if(eventReceived && amount<0)Update(DefaultHeadset(devices), clock.ElapsedMilliseconds);
                if(resetVolume){observer.Dispose();resetVolume=false;}
                if(volume)observer.Poll(devices,amount);
                if(clock.ElapsedMilliseconds<nextCheck)continue;
                nextCheck=clock.ElapsedMilliseconds+750;
                if(Array.IndexOf(args,"game")>=0){
                    bool next=Extras.Gaming(args[0]);if(game!=next){game=next;Console.WriteLine(next?"game:on":"game:off");}
                }
                if(Array.IndexOf(args,"duck")>=0){
                    bool next=Extras.Chat(devices);if(chat!=next){chat=next;Console.WriteLine(next?"duck:on":"duck:off");}
                }
            }
        } finally { devices.UnregisterEndpointNotificationCallback(this); }
    }

    [MTAThread] static int Main(string[] args) {
        try { if(args.Length==1&&args[0]=="--buttons")ControllerButtons.Run();else if(args.Length==2&&args[0]=="--cert")Extras.Certificate(args[1]);else new AudioWatch().Run(args); return 0; }
        catch (Exception e) { Console.Error.WriteLine(e.GetType().Name); return 1; }
    }
}

[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISessions {
    void GetAudioSessionControl(); void GetSimpleAudioVolume();
    void GetSessionEnumerator(out ISessionList list);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISessionList {
    void GetCount(out int n);
    void GetSession(int i,out IControl control);
}
[ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IControl {
    void GetState(out int n);void GetDisplayName();void SetDisplayName();void GetIconPath();void SetIconPath();
    void GetGroupingParam();void SetGroupingParam();void RegisterAudioSessionNotification();void UnregisterAudioSessionNotification();
    void GetSessionIdentifier();void GetSessionInstanceIdentifier();void GetProcessId(out int pid);
}
[ComImport,Guid("5CDF2C82-841E-4546-9722-0CF74078229A"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEndpointVolume {
    void RegisterControlChangeNotify();void UnregisterControlChangeNotify();void GetChannelCount();
    void SetMasterVolumeLevel();void SetMasterVolumeLevelScalar(float v,ref Guid context);
    void GetMasterVolumeLevel();void GetMasterVolumeLevelScalar(out float v);
}

sealed class VolumeObserver:IDisposable {
    IEndpointVolume endpoint;
    int previous=-1;
    public void Dispose(){
        if(endpoint!=null)Marshal.ReleaseComObject(endpoint);
        endpoint=null;previous=-1;
    }
    public void Poll(IDevices devices,int set){
        try{
            if(endpoint==null){
                IDevice dev;
                if(devices.GetDefaultAudioEndpoint(0,1,out dev)<0||dev==null)return;
                try{
                    Guid iid=typeof(IEndpointVolume).GUID;IntPtr p;
                    dev.Activate(ref iid,23,IntPtr.Zero,out p);
                    try{endpoint=(IEndpointVolume)Marshal.GetObjectForIUnknown(p);}finally{Marshal.Release(p);}
                }finally{Marshal.ReleaseComObject(dev);}
            }
            if(set>=0&&set<=100){
                Guid context=Guid.Empty;
                endpoint.SetMasterVolumeLevelScalar(set/100f,ref context);
            }
            float level;endpoint.GetMasterVolumeLevelScalar(out level);
            int next=(int)Math.Round(level*100);
            if(previous>=0&&previous!=next&&set<0)Console.WriteLine("output:"+next);
            previous=next;
        }catch(Exception){Dispose();}
    }
}

static class Extras {
    [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
    [StructLayout(LayoutKind.Sequential)] struct Info {public int cb;public Rect monitor,work;public int flags;}
    [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]static extern IntPtr MonitorFromWindow(IntPtr w,int mode);
    [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr w,out Rect r);
    [DllImport("user32.dll")]static extern bool GetMonitorInfo(IntPtr m,ref Info i);
    [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr w,out uint pid);
    [DllImport("user32.dll")]static extern int GetClassName(IntPtr w,System.Text.StringBuilder name,int n);
    public static bool Gaming(string parent) {
        IntPtr w=GetForegroundWindow();uint pid;GetWindowThreadProcessId(w,out pid);
        var cls=new System.Text.StringBuilder(128);GetClassName(w,cls,128);
        if(w==IntPtr.Zero||pid.ToString()==parent||Regex.IsMatch(cls.ToString(),@"^(WorkerW|Progman|Shell_TrayWnd)$"))return false;
        Rect r;var i=new Info();i.cb=Marshal.SizeOf(i);
        if(!GetWindowRect(w,out r)||!GetMonitorInfo(MonitorFromWindow(w,2),ref i))return false;
        return r.left<=i.monitor.left && r.right>=i.monitor.right && r.top<=i.monitor.top && r.bottom>=i.monitor.bottom;
    }
    public static bool Chat(IDevices devices) {
        IDevice dev=null; ISessions manager=null;ISessionList list=null;
        try {
            if(devices.GetDefaultAudioEndpoint(1,2,out dev)<0||dev==null)return false;
            Guid g=typeof(ISessions).GUID; IntPtr ptr;
            dev.Activate(ref g,23,IntPtr.Zero,out ptr);
            try {manager=(ISessions)Marshal.GetObjectForIUnknown(ptr);}finally{Marshal.Release(ptr);}
            manager.GetSessionEnumerator(out list);int n;list.GetCount(out n);
            for(int j=0;j<n;j++){
                IControl c=null;
                try{
                    list.GetSession(j,out c);int state,id;c.GetState(out state);if(state!=1)continue;c.GetProcessId(out id);
                    using(var process=System.Diagnostics.Process.GetProcessById(id)){
                        if(Regex.IsMatch(process.ProcessName,@"^(discord(canary|ptb)?|ms-teams|teams|telegram|zoom|skype|slack|whatsapp|viber|teamspeak.*|ts3client.*|element|chrome|msedge|firefox|browser)$",RegexOptions.IgnoreCase))return true;
                    }
                }catch(Exception){}finally{if(c!=null)Marshal.ReleaseComObject(c);}
            }
        }catch(Exception){}finally{
            if(list!=null)Marshal.ReleaseComObject(list);
            if(manager!=null)Marshal.ReleaseComObject(manager);
            if(dev!=null)Marshal.ReleaseComObject(dev);
        }
        return false;
    }
    public static void Certificate(string ip) {
        using(var key=System.Security.Cryptography.RSA.Create(2048)){
            var csr=new CertificateRequest("CN=Music Island",key,System.Security.Cryptography.HashAlgorithmName.SHA256,System.Security.Cryptography.RSASignaturePadding.Pkcs1);
            var san=new SubjectAlternativeNameBuilder();san.AddIpAddress(System.Net.IPAddress.Parse(ip));
            csr.CertificateExtensions.Add(san.Build());
            using(var cert=csr.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-10),DateTimeOffset.UtcNow.AddDays(1))){
                Console.WriteLine(Convert.ToBase64String(cert.Export(X509ContentType.Pfx,"")));
                Console.WriteLine(Convert.ToBase64String(cert.RawData));
            }
        }
    }
}


// Dedicated mode for WinMM game controls. No keyboard events, axes or device names.
static class ControllerButtons {
    [StructLayout(LayoutKind.Sequential)]
    struct State {
        public uint Size,Flags,X,Y,Z,R,U,V,Buttons,ButtonCount,Pov,Reserved1,Reserved2;
    }
    [DllImport("winmm.dll")] static extern uint joyGetNumDevs();
    [DllImport("winmm.dll")] static extern uint joyGetPosEx(uint id,ref State state);
    public static void Run() {
        var stop=new ManualResetEvent(false);
        var input=new Thread(()=>{try{Console.ReadLine();}finally{stop.Set();}});
        input.IsBackground=true;input.Start();
        var clock=System.Diagnostics.Stopwatch.StartNew();
        var ready=new bool[16];var old=new uint[16];var directions=new int[16];
        var retry=new long[16];long refresh=0;uint count=0;
        const uint ReturnButtons=0x80,ReturnPovContinuous=0x200;
        var state=new State { Size=(uint)Marshal.SizeOf(typeof(State)), Flags=ReturnButtons|ReturnPovContinuous };
        do {
            long now=clock.ElapsedMilliseconds;
            if(now>=refresh){count=Math.Min(16u,joyGetNumDevs());refresh=now+3000;}
            bool connected=false;
            for(uint i=0;i<count;i++){
                if(now<retry[i])continue;
                state.Pov=0xffff;state.Buttons=0;
                if(joyGetPosEx(i,ref state)!=0){ready[i]=false;retry[i]=now+1500;continue;}
                connected=true;
                int dir=state.Pov>=36000?-1:(int)((state.Pov+2250)/4500)%8;
                if(ready[i]){
                    uint pressed=state.Buttons&~old[i];
                    for(int bit=0;pressed!=0;bit++,pressed>>=1)
                        if((pressed&1)!=0)Console.WriteLine("Joy"+i+":"+(bit+1));
                    if(dir>=0&&dir!=directions[i])Console.WriteLine("Joy"+i+":POV"+dir);
                }
                ready[i]=true;old[i]=state.Buttons;directions[i]=dir;
            }
            if(stop.WaitOne(connected?16:500))break;
        } while(true);
    }
}
