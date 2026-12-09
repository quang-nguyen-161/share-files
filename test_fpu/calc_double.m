% calc_double.m - MATLAB port of calc_double.py

ab = read_f64('double_input.bin');
n  = 2 * floor(numel(ab) / 2);              % drop an unpaired last value, like zip()
a  = ab(1:2:n);
b  = ab(2:2:n);

write_f64('ref_add.bin', a + b);
write_f64('ref_sub.bin', a - b);
write_f64('ref_mul.bin', a .* b);
write_f64('ref_div.bin', a ./ b);           % IEEE 754: x/0 -> +-Inf, 0/0 -> NaN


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
