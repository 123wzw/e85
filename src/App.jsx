import React, { useState, useRef } from 'react';
import JSZip from 'jszip';
import { loadFFmpeg, extractFrames, formatFileSize, getFileSizeCategory, LARGE_FILE_THRESHOLD, MAX_SUPPORTED_SIZE } from './ffmpegUtils';

function App() {
  const [ffmpegLoaded, setFfmpegLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [frames, setFrames] = useState([]);
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState('');
  const [fileSizeCategory, setFileSizeCategory] = useState('normal');
  const [useWorkerFS, setUseWorkerFS] = useState(false);
  const [selectedFrames, setSelectedFrames] = useState(new Set());
  const [zipLoading, setZipLoading] = useState(false);
  const fileInputRef = useRef(null);

  const handleLoadFFmpeg = async () => {
    setLoading(true);
    setStatus('正在加载 FFmpeg...');
    setProgress(0);
    try {
      await loadFFmpeg((p) => {
        setProgress(p * 100);
      });
      setFfmpegLoaded(true);
      setStatus('FFmpeg 加载完成！');
    } catch (error) {
      console.error('Failed to load FFmpeg:', error);
      setStatus('FFmpeg 加载失败，请刷新重试');
    }
    setLoading(false);
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file && file.type.startsWith('video/')) {
      setVideoFile(file);
      if (videoPreview) {
        URL.revokeObjectURL(videoPreview);
      }
      setVideoPreview(URL.createObjectURL(file));
      setFrames([]);
      setSelectedFrames(new Set());
      
      const category = getFileSizeCategory(file.size);
      setFileSizeCategory(category);
      
      const shouldUseWorkerFS = file.size >= LARGE_FILE_THRESHOLD;
      setUseWorkerFS(shouldUseWorkerFS);
      
      let statusMsg = '已选择视频: ' + file.name + ' (' + formatFileSize(file.size) + ')';
      
      if (category === 'too_large') {
        statusMsg = statusMsg + ' ⚠️ 文件过大，超过 WebAssembly 2GB 限制';
      } else if (category === 'large') {
        statusMsg = statusMsg + ' 📁 使用 WORKERFS 流式处理模式';
      }
      
      setStatus(statusMsg);
    }
  };

  const handleExtractFrames = async () => {
    if (!videoFile || !ffmpegLoaded) return;
    
    if (fileSizeCategory === 'too_large') {
      setStatus('❌ 文件超过 2GB，WebAssembly 不支持');
      return;
    }

    setLoading(true);
    let modeText = useWorkerFS ? 'WORKERFS 模式' : '标准模式';
    setStatus('正在提取帧... (' + modeText + ')');
    setProgress(0);

    try {
      const ffmpeg = await loadFFmpeg();
      const extractedFrames = await extractFrames(
        ffmpeg, 
        videoFile, 
        (p) => {
          setProgress(p * 100);
        },
        useWorkerFS
      );
      setFrames(extractedFrames);
      const allSelected = new Set(extractedFrames.map(f => f.index));
      setSelectedFrames(allSelected);
      setStatus('✅ 提取完成！共 ' + extractedFrames.length + ' 帧 (' + modeText + ')');
    } catch (error) {
      console.error('Failed to extract frames:', error);
      setStatus('❌ 提取帧失败，请重试');
    }
    setLoading(false);
  };

  const handleDownloadAll = () => {
    frames.forEach((frame, index) => {
      setTimeout(() => {
        const link = document.createElement('a');
        link.href = frame.url;
        link.download = frame.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }, index * 100);
    });
  };

  const toggleFrameSelection = (frameIndex) => {
    const newSelected = new Set(selectedFrames);
    if (newSelected.has(frameIndex)) {
      newSelected.delete(frameIndex);
    } else {
      newSelected.add(frameIndex);
    }
    setSelectedFrames(newSelected);
  };

  const selectAllFrames = () => {
    const allSelected = new Set(frames.map(f => f.index));
    setSelectedFrames(allSelected);
  };

  const deselectAllFrames = () => {
    setSelectedFrames(new Set());
  };

  const downloadSelectedAsZip = async () => {
    if (selectedFrames.size === 0) {
      setStatus('⚠️ 请先选择要下载的帧');
      return;
    }

    setZipLoading(true);
    setStatus('正在打包 ZIP 文件...');

    try {
      const zip = new JSZip();
      const selectedFramesList = frames.filter(f => selectedFrames.has(f.index));
      
      for (const frame of selectedFramesList) {
        const response = await fetch(frame.url);
        const blob = await response.blob();
        zip.file(frame.name, blob);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipUrl = URL.createObjectURL(zipBlob);
      
      const link = document.createElement('a');
      link.href = zipUrl;
      const baseName = videoFile ? videoFile.name.replace(/\.[^/.]+$/, '') : 'frames';
      link.download = baseName + '_selected_frames.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(zipUrl);

      setStatus('✅ ZIP 下载完成！共 ' + selectedFrames.size + ' 帧');
    } catch (error) {
      console.error('Failed to create ZIP:', error);
      setStatus('❌ ZIP 打包失败，请重试');
    }

    setZipLoading(false);
  };

  const toggleMemoryMode = () => {
    setUseWorkerFS(!useWorkerFS);
  };

  const progressWidth = progress + '%';
  const selectedCount = selectedFrames.size;

  return (
    <div className="app">
      <header>
        <h1>视频帧提取器</h1>
        <p>使用 FFmpeg.wasm 从视频中按每秒一帧提取图片</p>
      </header>

      <main>
        <section className="section">
          <h2>1. 加载 FFmpeg</h2>
          <button
            className="btn btn-primary"
            onClick={handleLoadFFmpeg}
            disabled={loading || ffmpegLoaded}
          >
            {ffmpegLoaded ? '✓ FFmpeg 已加载' : loading ? '加载中...' : '加载 FFmpeg'}
          </button>
          {status && <p className="status">{status}</p>}
          {loading && (
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: progressWidth }}
              />
            </div>
          )}
        </section>

        <section className="section">
          <h2>2. 上传视频</h2>
          <input
            type="file"
            ref={fileInputRef}
            accept="video/*"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
          <button
            className="btn btn-secondary"
            onClick={() => fileInputRef.current && fileInputRef.current.click()}
            disabled={!ffmpegLoaded || loading}
          >
            选择视频文件
          </button>
          
          {videoFile && (
            <div className="file-info">
              <p><strong>文件名:</strong> {videoFile.name}</p>
              <p><strong>大小:</strong> {formatFileSize(videoFile.size)}</p>
              
              {fileSizeCategory === 'large' && (
                <div className="info-box info-warning">
                  <span>📁</span>
                  <div>
                    <p><strong>大文件检测</strong></p>
                    <p>文件超过 100MB，已自动启用 WORKERFS 流式处理模式，避免内存溢出</p>
                  </div>
                </div>
              )}
              
              {fileSizeCategory === 'too_large' && (
                <div className="info-box info-error">
                  <span>⚠️</span>
                  <div>
                    <p><strong>文件过大</strong></p>
                    <p>WebAssembly 目前最大支持 2GB 文件，该文件无法处理</p>
                  </div>
                </div>
              )}
              
              {fileSizeCategory === 'normal' && (
                <div className="mode-toggle">
                  <label>
                    <input
                      type="checkbox"
                      checked={useWorkerFS}
                      onChange={toggleMemoryMode}
                    />
                    <span>强制使用 WORKERFS 模式 (测试用)</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {videoPreview && (
            <div className="video-preview">
              <video src={videoPreview} controls width="400" />
            </div>
          )}
        </section>

        <section className="section">
          <h2>3. 提取帧</h2>
          <button
            className="btn btn-success"
            onClick={handleExtractFrames}
            disabled={!videoFile || loading || !ffmpegLoaded || fileSizeCategory === 'too_large'}
          >
            {loading ? '处理中...' : '提取帧 (每秒一帧)'}
          </button>
          
          {videoFile && fileSizeCategory !== 'too_large' && (
            <p className="mode-indicator">
              当前模式: <strong>{useWorkerFS ? 'WORKERFS 流式处理' : '标准内存模式'}</strong>
            </p>
          )}
        </section>

        {frames.length > 0 && (
          <section className="section">
            <div className="frames-header">
              <h2>提取结果 ({frames.length} 帧)</h2>
              <div className="download-buttons">
                <button 
                  className="btn btn-sm btn-secondary" 
                  onClick={selectAllFrames}
                >
                  全选
                </button>
                <button 
                  className="btn btn-sm btn-secondary" 
                  onClick={deselectAllFrames}
                >
                  取消全选
                </button>
                <button 
                  className="btn btn-sm btn-primary" 
                  onClick={downloadSelectedAsZip}
                  disabled={zipLoading || selectedCount === 0}
                >
                  {zipLoading ? '打包中...' : '下载选中 (' + selectedCount + ') ZIP'}
                </button>
                <button className="btn btn-sm btn-secondary" onClick={handleDownloadAll}>
                  全部单张下载
                </button>
              </div>
            </div>
            <p className="selection-info">
              已选择 <strong>{selectedCount}</strong> / {frames.length} 帧
            </p>
            <div className="frames-grid">
              {frames.map((frame) => {
                const isSelected = selectedFrames.has(frame.index);
                return (
                  <div 
                    key={frame.index} 
                    className={'frame-item ' + (isSelected ? 'selected' : '')}
                    onClick={() => toggleFrameSelection(frame.index)}
                  >
                    <div className="frame-checkbox">
                      <input 
                        type="checkbox" 
                        checked={isSelected}
                        onChange={() => {}}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFrameSelection(frame.index);
                        }}
                      />
                    </div>
                    <img src={frame.url} alt={'Frame ' + frame.index} />
                    <span className="frame-label">第 {frame.index} 秒</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
