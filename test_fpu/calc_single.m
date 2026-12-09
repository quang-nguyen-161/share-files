% calc_single.m - MATLAB port of calc_single.py
% sinpi/cospi do exact argument reduction, so pi*x is never rounded first.

x = read_f64('single_input.bin');

write_f64('ref_sin.bin',  sinpi(x));        % sin(pi*x)
write_f64('ref_cos.bin',  cospi(x));        % cos(pi*x)
write_f64('ref_atan.bin', atan(x) / pi);    % atan(x)/pi

% sqrt: negative -> NaN (MATLAB would otherwise return a complex number)
y  = NaN(size(x));
ok = ~(x < 0);                              % keeps -0 and NaN exactly like Python
y(ok) = sqrt(x(ok));
write_f64('ref_sqrt.bin', y);


function v = read_f64(path)
    % Read little-endian float64 values; a trailing partial value is dropped
    fid = fopen(path, 'r', 'ieee-le');
    assert(fid >= 0, 'Cannot open %s', path);
    v = fread(fid, Inf, 'float64=>double');
    fclose(fid);
end

function write_f64(path, v)
    % Write values as little-endian float64
    fid = fopen(path, 'w', 'ieee-le');
    assert(fid >= 0, 'Cannot open %s', path);
    fwrite(fid, v, 'float64');
    fclose(fid);
end
