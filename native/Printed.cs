using System;
using System.Linq;
using Windows.Graphics.Imaging;
using Windows.Globalization;
using Windows.Media.Ocr;
using Windows.Storage.Streams;
// Optional on-device OCR for printed Russian rules. Called off the WebView thread.
static class Printed {
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> op) {
        var watch=System.Diagnostics.Stopwatch.StartNew();
        while(op.Status==Windows.Foundation.AsyncStatus.Started){
            if(watch.Elapsed.TotalSeconds>5){op.Cancel();throw new TimeoutException();}
            System.Threading.Thread.Sleep(15);
        }
        return op.GetResults();
    }
    public static string Read(byte[] bytes){
        var ru=new Language("ru");
        if(!OcrEngine.IsLanguageSupported(ru))return "";
        using(var input=new InMemoryRandomAccessStream()){
            using(var w=new DataWriter(input)){
                w.WriteBytes(bytes);
                Wait<uint>(w.StoreAsync());
                w.DetachStream();
            }
            input.Seek(0);
            var decoder=Wait(BitmapDecoder.CreateAsync(input));
            using(var frame=Wait(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore))){
                var result=Wait(OcrEngine.TryCreateFromLanguage(ru).RecognizeAsync(frame));
                return string.Join("\n",result.Lines.Select(line=>line.Text));
            }
        }
    }
}
